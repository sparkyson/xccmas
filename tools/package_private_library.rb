#!/usr/bin/env ruby
# Build Merry Memories' encrypted index/media package and copy plaintext keyword sidecars.
require 'base64'
require 'digest'
require 'fileutils'
require 'io/console'
require 'json'
require 'open3'
require 'openssl'
require 'securerandom'
require 'time'
require 'tmpdir'

INDEX_ITERATIONS = 310_000
STDOUT.sync = true
IMAGE_EXTENSIONS = %w[jpg jpeg heic heif png tif tiff webp avif gif].freeze
VIDEO_EXTENSIONS = %w[mov mp4 m4v avi mkv].freeze
IMAGE_MIMES = { 'jpg'=>'image/jpeg','jpeg'=>'image/jpeg','png'=>'image/png','webp'=>'image/webp',
                'gif'=>'image/gif','avif'=>'image/avif','heic'=>'image/heic','heif'=>'image/heif',
                'tif'=>'image/tiff','tiff'=>'image/tiff' }.freeze
VIDEO_MIMES = { 'mov'=>'video/quicktime','mp4'=>'video/mp4','m4v'=>'video/x-m4v',
                'avi'=>'video/x-msvideo','mkv'=>'video/x-matroska' }.freeze

def fail_with(message)
  warn "Error: #{message}"
  exit 1
end

def prompt_password(label)
  print label
  STDIN.noecho(&:gets).to_s.chomp
ensure
  puts
end

def gcm_operation(helper, operation, bytes, key, iv)
  input = key.b + iv.b + bytes.b
  stdout, stderr, status = Open3.capture3(helper, operation, stdin_data: input, binmode: true)
  raise "AES-GCM #{operation} failed: #{stderr}" unless status.success?
  stdout
end

def encrypt_gcm(bytes, key, helper)
  iv = SecureRandom.random_bytes(12)
  ciphertext = gcm_operation(helper, 'encrypt', bytes, key, iv)
  [iv, ciphertext]
end

def verify_gcm(ciphertext, iv, key, original, helper)
  raise 'missing AES-GCM authentication tag' if ciphertext.bytesize < 16
  plain = gcm_operation(helper, 'decrypt', ciphertext, key, iv)
  raise 'encrypted payload verification failed' unless Digest::SHA256.digest(plain) == Digest::SHA256.digest(original)
end

def file_kind(path)
  ext = File.extname(path).delete_prefix('.').downcase
  VIDEO_EXTENSIONS.include?(ext) ? 'video' : 'image'
end

def collect_files(source)
  Dir.glob(File.join(source, '**', '*'), File::FNM_DOTMATCH).select do |path|
    next false unless File.file?(path) && !File.symlink?(path)
    ext = File.extname(path).delete_prefix('.').downcase
    IMAGE_EXTENSIONS.include?(ext) || VIDEO_EXTENSIONS.include?(ext)
  end.sort
end

def compile_helper(source, output, frameworks)
  command = ['xcrun', 'clang', '-O2', '-fobjc-arc', *frameworks.flat_map { |name| ['-framework', name] }, source, '-o', output]
  stdout, stderr, status = Open3.capture3(*command)
  raise "Could not compile #{File.basename(source)}: #{stdout}#{stderr}" unless status.success?
end

def read_metadata(helper, path)
  stdout, stderr, status = Open3.capture3(helper, path)
  raise "Could not read metadata for #{File.basename(path)}: #{stderr}" unless status.success?
  JSON.parse(stdout)
end

def encrypt_media(bytes, mime_type, key, media_dir, media, helper)
  name = "#{SecureRandom.uuid}.vault"
  iv, ciphertext = encrypt_gcm(bytes, key, helper)
  File.binwrite(File.join(media_dir, name), ciphertext)
  verify_gcm(ciphertext, iv, key, bytes, helper)
  media[name] = { 'iv' => Base64.strict_encode64(iv), 'type' => mime_type }
  name
end

def photo_date(metadata, path)
  value = metadata['taken'].to_s
  if value.empty?
    filename_date = File.basename(path)[/\A(\d{4}-\d{2}-\d{2})/, 1]
    value = filename_date ? "#{filename_date}T12:00:00" : File.mtime(path).localtime.strftime('%Y-%m-%dT%H:%M:%S')
  end
  value = value + 'T12:00:00' if value.match?(/\A\d{4}-\d{2}-\d{2}\z/)
  raise "Unusable date for #{File.basename(path)}: #{value}" unless value.match?(/\A\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\z/)
  value
end

def main
  options = {}
  i = 0
  while i < ARGV.length
    flag = ARGV[i]
    if flag == '--move'
      options['move'] = true
      i += 1
    elsif %w[--source --destination].include?(flag) && ARGV[i + 1]
      options[flag.delete_prefix('--')] = ARGV[i + 1]
      i += 2
    elsif flag == '--help' || flag == '-h'
      puts 'Usage: ruby tools/package_private_library.rb --source local-photos --destination private-library [--move]'
      puts 'The index and media are encrypted for Merry Memories; per-file keyword sidecars stay plaintext.'
      puts '--move removes source media and sidecars only after the package is complete and verified.'
      return
    else
      fail_with("Unknown or incomplete option: #{flag}")
    end
  end
  fail_with('Pass --source and --destination.') unless options['source'] && options['destination']
  source = File.expand_path(options['source'])
  destination = File.expand_path(options['destination'])
  fail_with("Source directory not found: #{source}") unless File.directory?(source)
  fail_with("Destination already exists: #{destination}") if File.exist?(destination)
  fail_with('Destination must be outside the source photo folder.') if destination.start_with?(source + File::SEPARATOR)

  paths = collect_files(source)
  fail_with('No supported image or movie files found.') if paths.empty?
  missing_sidecars = paths.reject { |path| File.file?("#{path}.json") }
  fail_with("#{missing_sidecars.length} media files have no plaintext .json sidecar.") unless missing_sidecars.empty?
  password = prompt_password('Library master password: ')
  confirmation = prompt_password('Repeat password: ')
  fail_with('Passwords did not match.') unless password == confirmation
  fail_with('Use a password of at least 10 characters.') if password.length < 10

  parent = File.dirname(destination)
  FileUtils.mkdir_p(parent)
  staging = File.join(parent, ".#{File.basename(destination)}.stage-#{SecureRandom.uuid}")
  media_dir = File.join(staging, 'media')
  sidecar_dir = File.join(staging, 'sidecars')
  FileUtils.mkdir_p([media_dir, sidecar_dir])
  work = Dir.mktmpdir('merry-library-')
  stage_name = 'starting local helper setup'
  current_file = nil
  begin
    metadata_helper = File.join(work, 'media-metadata')
    frame_helper = File.join(work, 'movie-frames')
    aes_helper = File.join(work, 'aes-gcm')
    root = File.expand_path('..', __dir__)
    puts 'Compiling local metadata, movie-frame, and AES-GCM helpers…'
    compile_helper(File.join(root, 'tools', 'media_metadata.m'), metadata_helper, %w[Foundation ImageIO AVFoundation CoreMedia])
    compile_helper(File.join(root, 'tools', 'extract_movie_frames.m'), frame_helper, %w[Foundation ImageIO AVFoundation CoreGraphics CoreMedia])
    swift_cache = File.join(work, 'swift-module-cache')
    stdout, stderr, status = Open3.capture3({ 'CLANG_MODULE_CACHE_PATH' => swift_cache }, 'swiftc', '-O', File.join(root, 'tools', 'aes_gcm.swift'), '-o', aes_helper)
    raise "Could not compile AES-GCM helper: #{stdout}#{stderr}" unless status.success?

    salt = SecureRandom.random_bytes(16)
    puts "Deriving the index key (PBKDF2-HMAC-SHA-256, #{INDEX_ITERATIONS} iterations)…"
    password_key = OpenSSL::PKCS5.pbkdf2_hmac(password, salt, INDEX_ITERATIONS, 32, 'sha256')
    media_key = SecureRandom.random_bytes(32)
    media = {}
    photos = []

    paths.each_with_index do |path, position|
      current_file = path.delete_prefix(source + File::SEPARATOR)
      stage_name = "processing media #{position + 1}/#{paths.length}"
      puts format('[%d/%d] Processing %s', position + 1, paths.length, current_file)
      kind = file_kind(path)
      extension = File.extname(path).delete_prefix('.').downcase
      original_name = File.basename(path)
      sidecar_relative = File.join('sidecars', path.delete_prefix(source + File::SEPARATOR) + '.json')
      sidecar_target = File.join(staging, sidecar_relative)
      FileUtils.mkdir_p(File.dirname(sidecar_target))
      FileUtils.cp("#{path}.json", sidecar_target)
      sidecar = JSON.parse(File.read("#{path}.json", encoding: 'UTF-8'))
      tags = Array(sidecar['keywords']).select { |tag| tag.is_a?(String) }.map(&:strip).reject(&:empty?).uniq.first(30)
      metadata = read_metadata(metadata_helper, path)
      lat = metadata['lat'].is_a?(Numeric) ? metadata['lat'].to_f : nil
      lng = metadata['lng'].is_a?(Numeric) ? metadata['lng'].to_f : nil
      lat = lng = nil unless lat && lng
      place = path.delete_prefix(source + File::SEPARATOR).split(File::SEPARATOR)[0...-1].join(', ')
      title = File.basename(path, File.extname(path))
      id = SecureRandom.uuid
      clue = tags.empty? ? 'Find this memory by its date.' : "Find a photo tagged ‘#{tags.first}’."

      if kind == 'image'
        mime = IMAGE_MIMES.fetch(extension)
        if %w[heic heif tif tiff].include?(extension)
          puts '  Creating browser preview and encrypting original…'
          converted = File.join(work, "preview-#{position}.jpg")
          _out, err, status = Open3.capture3('sips', '-s', 'format', 'jpeg', '-Z', '2000', path, '--out', converted)
          raise "Could not make browser preview for #{original_name}: #{err}" unless status.success?
          image_name = encrypt_media(File.binread(converted), 'image/jpeg', media_key, media_dir, media, aes_helper)
          original_image = encrypt_media(File.binread(path), mime, media_key, media_dir, media, aes_helper)
        else
          puts '  Encrypting image…'
          image_name = encrypt_media(File.binread(path), mime, media_key, media_dir, media, aes_helper)
          original_image = nil
        end
        video_name = nil
      else
        puts '  Extracting movie preview and encrypting movie…'
        frame_dir = File.join(work, "frames-#{position}")
        stdout, stderr, status = Open3.capture3(frame_helper, path, frame_dir)
        raise "Could not extract movie poster for #{original_name}: #{stderr}" unless status.success?
        poster = stdout.lines.map(&:strip).find { |entry| !entry.empty? }
        raise "Movie has no readable frame: #{original_name}" unless poster
        image_name = encrypt_media(File.binread(poster), 'image/jpeg', media_key, media_dir, media, aes_helper)
        video_name = encrypt_media(File.binread(path), VIDEO_MIMES.fetch(extension), media_key, media_dir, media, aes_helper)
        original_image = nil
      end

      photo = {
        'id' => id,
        'title' => title,
        'place' => place.empty? ? 'Unknown location' : place,
        'date' => photo_date(metadata, path),
        'caption' => '',
        'image' => image_name,
        'clue' => clue,
        'tags' => [],
        'lat' => lat,
        'lng' => lng,
        'metadataPath' => sidecar_relative,
        'kind' => kind,
      }
      photo['video'] = video_name if video_name
      photo['originalImage'] = original_image if original_image
      photos << photo
      puts format('  Finished %d/%d', position + 1, paths.length)
    end

    index = {
      'version' => 2,
      'libraryId' => SecureRandom.uuid,
      'photos' => photos,
      'found' => [],
      'media' => media,
      'contentKey' => Base64.strict_encode64(media_key),
    }
    stage_name = 'writing encrypted index'
    puts 'Encrypting and writing the index…'
    index_bytes = JSON.generate(index)
    iv, ciphertext = encrypt_gcm(index_bytes, password_key, aes_helper)
    envelope = {
      'format' => 'merry-memories',
      'version' => 1,
      'cipher' => 'AES-256-GCM',
      'kdf' => 'PBKDF2-SHA-256',
      'iterations' => INDEX_ITERATIONS,
      'salt' => Base64.strict_encode64(salt),
      'iv' => Base64.strict_encode64(iv),
      'ciphertext' => Base64.strict_encode64(ciphertext),
    }
    File.write(File.join(staging, 'index.encrypted.json'), JSON.pretty_generate(envelope) + "\n")
    File.rename(staging, destination)
  rescue StandardError => error
    FileUtils.rm_rf(staging)
    detail = error.message.to_s.empty? ? '(no error message supplied)' : error.message
    location = current_file ? " while handling #{current_file}" : ''
    fail_with("Packaging stopped during #{stage_name}#{location}. Source files are unchanged. #{error.class}: #{detail}")
  ensure
    FileUtils.rm_rf(work)
  end

  if options['move']
    puts "Removing #{paths.length} source media files and sidecars…"
    paths.each_with_index do |path, position|
      File.delete(path)
      File.delete("#{path}.json")
      puts format('  Removed %d/%d', position + 1, paths.length) if (position + 1) % 10 == 0 || position + 1 == paths.length
    end
    puts "Moved source media and plaintext sidecars into #{destination}."
  else
    puts 'Source files were kept. Add --move after reviewing the encrypted package.'
  end
  puts "Saved encrypted index, #{media.length} encrypted media payloads, and #{photos.length} sidecars to #{destination}."
end

main
