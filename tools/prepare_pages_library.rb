#!/usr/bin/env ruby
# Prepare the encrypted library for GitHub Pages without adding the full-size
# originals that the browser game never loads. Oversized ciphertext is split
# into GitHub-safe files; the page reassembles it before AES-GCM decryption.
require 'base64'
require 'fileutils'
require 'io/console'
require 'json'
require 'open3'
require 'openssl'
require 'securerandom'
require 'tmpdir'

ITERATIONS = 310_000
CHUNK_BYTES = 80 * 1024 * 1024
MAX_LIBRARY_BYTES = 900 * 1024 * 1024
VAULT_NAME = /\A[a-f0-9-]{36}\.vault\z/

def fail_with(message)
  warn "Error: #{message}"
  exit 1
end

def aes_gcm_operation(helper, operation, bytes, key, iv)
  input = key.b + iv.b + bytes.b
  stdout, stderr, status = Open3.capture3(helper, operation, stdin_data: input, binmode: true)
  raise "AES-GCM #{operation} failed: #{stderr}" unless status.success?
  stdout
end

def decrypt_index(envelope, password, helper)
  unless envelope['format'] == 'merry-memories' && envelope['version'] == 1 &&
         envelope['cipher'] == 'AES-256-GCM' && envelope['kdf'] == 'PBKDF2-SHA-256' && envelope['iterations'] == ITERATIONS
    raise 'Unsupported encrypted index format.'
  end
  salt = Base64.strict_decode64(envelope.fetch('salt'))
  iv = Base64.strict_decode64(envelope.fetch('iv'))
  bytes = Base64.strict_decode64(envelope.fetch('ciphertext'))
  raise 'The encrypted index is incomplete.' unless salt.bytesize == 16 && iv.bytesize == 12 && bytes.bytesize > 16
  key = OpenSSL::PKCS5.pbkdf2_hmac(password, salt, ITERATIONS, 32, 'sha256')
  JSON.parse(aes_gcm_operation(helper, 'decrypt', bytes, key, iv))
rescue StandardError => error
  raise 'Could not open this library. Check the password and that the index is unchanged.' if error.message.start_with?('AES-GCM decrypt failed')
  raise
end

def encrypt_index(index, password, helper)
  salt = SecureRandom.random_bytes(16)
  iv = SecureRandom.random_bytes(12)
  key = OpenSSL::PKCS5.pbkdf2_hmac(password, salt, ITERATIONS, 32, 'sha256')
  ciphertext = aes_gcm_operation(helper, 'encrypt', JSON.generate(index).encode(Encoding::UTF_8).b, key, iv)
  {
    'format' => 'merry-memories', 'version' => 1, 'cipher' => 'AES-256-GCM',
    'kdf' => 'PBKDF2-SHA-256', 'iterations' => ITERATIONS,
    'salt' => Base64.strict_encode64(salt), 'iv' => Base64.strict_encode64(iv),
    'ciphertext' => Base64.strict_encode64(ciphertext)
  }
end

def prompt_password
  print 'Library master password: '
  STDIN.noecho(&:gets).to_s.chomp
ensure
  puts
end

def copy_media(source, target, name, entry)
  path = File.join(source, 'media', name)
  raise "Missing encrypted media file #{name}." unless File.file?(path) && !File.symlink?(path)
  if File.size(path) <= CHUNK_BYTES
    FileUtils.cp(path, File.join(target, 'media', name))
    entry.delete('parts')
    return File.size(path)
  end

  parts = []
  File.open(path, 'rb') do |input|
    part_number = 1
    while (chunk = input.read(CHUNK_BYTES))
      part = format('%s.part-%03d', name, part_number)
      File.binwrite(File.join(target, 'media', part), chunk)
      parts << part
      part_number += 1
    end
  end
  entry['parts'] = parts
  puts "  Split #{name} into #{parts.length} pieces (each at most 80 MiB)."
  File.size(path)
end

def main
  source = File.expand_path(ARGV[0] || 'private-library')
  destination = File.expand_path(ARGV[1] || 'pages-library')
  fail_with 'Source and destination must be different folders.' if source == destination
  fail_with 'The destination cannot be inside the source library.' if destination.start_with?(source + File::SEPARATOR)
  index_path = File.join(source, 'index.encrypted.json')
  fail_with "Could not find #{index_path}." unless File.file?(index_path)
  password = prompt_password
  fail_with 'Enter your library master password.' if password.empty?

  work = Dir.mktmpdir('xccmas-pages-library-')
  helper = File.join(work, 'aes-gcm')
  swift_source = File.join(__dir__, 'aes_gcm.swift')
  stdout, stderr, status = Open3.capture3({ 'CLANG_MODULE_CACHE_PATH' => File.join(work, 'swift-module-cache') }, 'swiftc', '-O', swift_source, '-o', helper)
  fail_with "Could not compile AES-GCM helper: #{stdout}#{stderr}" unless status.success?
  index = decrypt_index(JSON.parse(File.read(index_path, encoding: 'UTF-8')), password, helper)
  fail_with 'This is not a supported encrypted media index.' unless index['version'] == 2 && index['media'].is_a?(Hash) && index['photos'].is_a?(Array)

  referenced = []
  index['photos'].each do |photo|
    photo.delete('originalImage')
    %w[image video].each do |field|
      name = photo[field]
      next unless name
      fail_with "The index contains an invalid media name: #{name}." unless name.match?(VAULT_NAME)
      referenced << name
    end
  end
  referenced.uniq!
  missing = referenced - index['media'].keys
  fail_with "The index references missing media metadata: #{missing.first}." unless missing.empty?

  parent = File.dirname(destination)
  FileUtils.mkdir_p(parent)
  staging = Dir.mktmpdir('.pages-library-', parent)
  begin
    FileUtils.mkdir_p(File.join(staging, 'media'))
    selected_media = {}
    total_bytes = 0
    referenced.each_with_index do |name, position|
      entry = index['media'].fetch(name).dup
      total_bytes += copy_media(source, staging, name, entry)
      selected_media[name] = entry
      puts format('[%d/%d] Prepared media', position + 1, referenced.length) if (position + 1) % 100 == 0
    end
    index['media'] = selected_media
    File.write(File.join(staging, 'index.encrypted.json'), JSON.pretty_generate(encrypt_index(index, password, helper)))
    sidecars = File.join(source, 'sidecars')
    FileUtils.cp_r(sidecars, File.join(staging, 'sidecars')) if File.directory?(sidecars)
    sidecar_bytes = Dir.glob(File.join(staging, 'sidecars', '**', '*'), File::FNM_DOTMATCH).sum { |path| File.file?(path) ? File.size(path) : 0 }
    output_bytes = total_bytes + sidecar_bytes + File.size(File.join(staging, 'index.encrypted.json'))
    raise format('The Pages library would be %.1f MiB, over the 900 MiB safety target. Nothing was published.', output_bytes / 1024.0 / 1024.0) if output_bytes > MAX_LIBRARY_BYTES

    backup = "#{destination}.previous-#{Process.pid}"
    raise "Refusing to replace existing backup path #{backup}." if File.exist?(backup)
    File.rename(destination, backup) if File.exist?(destination)
    begin
      File.rename(staging, destination)
    rescue
      File.rename(backup, destination) if File.exist?(backup) && !File.exist?(destination)
      raise
    end
    FileUtils.rm_rf(backup) if File.exist?(backup)
    puts format('Wrote %d encrypted media files, %d plaintext sidecars, and an encrypted index to %s (%.1f MiB).', referenced.length, Dir.glob(File.join(destination, 'sidecars', '**', '*.json')).length, destination, output_bytes / 1024.0 / 1024.0)
  ensure
    FileUtils.rm_rf(staging) if staging && File.exist?(staging)
  end
rescue JSON::ParserError => error
  fail_with "Invalid JSON: #{error.message}"
rescue StandardError => error
  fail_with error.message
ensure
  FileUtils.rm_rf(work) if defined?(work) && work
end

main
