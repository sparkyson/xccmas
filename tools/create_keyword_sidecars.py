#!/usr/bin/env python3
"""Create per-folder photo and movie keyword sidecars with a local Ollama vision model."""
import argparse
import base64
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_PHOTOS = ROOT / 'local-photos'
DEFAULT_MODEL = 'qwen3-vl:4b-instruct'
ANALYSIS_VERSION = 'normalized-v2'
IGNORED_KEYWORDS = {
    'two people', 'smiling', 'jeans', 'window', 'close-up', 'man', 'woman', 'person', 'kissing', 'sky',
    'shoes', 'black shirt', 'curly hair', 'building', 'sunlight', 'backpack', 'close together', 'buildings',
    't-shirt', 'water', 'beard', 'phone', 'flowers', 'green jacket', 'reflection', 'striped shirt', 'clouds',
    'headphones', 'curtains', 'hand'
}
IRREGULARS = {'people': 'person', 'men': 'man', 'women': 'woman', 'children': 'child', 'feet': 'foot',
              'teeth': 'tooth', 'mice': 'mouse', 'geese': 'goose', 'buses': 'bus', 'gases': 'gas',
              'statuses': 'status'}
NO_SINGULAR = {'glasses', 'sunglasses', 'headphones', 'clothes', 'series', 'species', 'news'}
MEDIA = {'.jpg', '.jpeg', '.heic', '.heif', '.png', '.tif', '.tiff', '.webp', '.avif', '.gif',
         '.mov', '.mp4', '.m4v', '.avi', '.mkv'}
SIDECAR_SUFFIX = '.json'
OLLAMA = 'http://127.0.0.1:11434'


def normalize_keyword(value):
    value = ''.join(char for char in unicodedata.normalize('NFD', value.lower())
                    if unicodedata.category(char) != 'Mn')
    value = ' '.join(value.replace('’', '').replace("'", '').replace('_', ' ').split())
    if not value:
        return ''
    words = value.split(' ')
    last = words[-1]
    singular = IRREGULARS.get(last, last)
    if last not in IRREGULARS and last not in NO_SINGULAR:
        if len(singular) > 4 and re.search(r'[^aeiou]ies$', singular):
            singular = singular[:-3] + 'y'
        elif len(singular) > 4 and re.search(r'(ches|shes|sses|xes|zes)$', singular):
            singular = singular[:-2]
        elif len(singular) > 3 and singular.endswith('s') and not singular.endswith(('ss', 'us', 'is')):
            singular = singular[:-1]
    words[-1] = singular
    return ' '.join(words)


IGNORED_KEYWORDS = {normalize_keyword(value) for value in IGNORED_KEYWORDS}


def api_json(path, data=None, timeout=30):
    body = None if data is None else json.dumps(data).encode('utf-8')
    request = Request(OLLAMA + path, data=body, headers={'Content-Type': 'application/json'})
    try:
        with urlopen(request, timeout=timeout) as response:
            return json.load(response)
    except HTTPError as exc:
        detail = exc.read().decode('utf-8', 'replace')
        raise RuntimeError(f'Ollama HTTP {exc.code}: {detail}') from exc
    except URLError as exc:
        raise RuntimeError('Cannot reach local Ollama at 127.0.0.1:11434. Run tools/setup_local_vision.sh first.') from exc


def ollama_model_ready(model):
    tags = api_json('/api/tags')
    names = {item.get('name') for item in tags.get('models', [])}
    if model not in names:
        raise RuntimeError(f'Model {model!r} is not downloaded. Run tools/setup_local_vision.sh first.')


def model_keywords(model, image_paths, kind):
    images = [base64.b64encode(Path(path).read_bytes()).decode('ascii') for path in image_paths]
    prompt = (
        f'Analyze this {"set of frames from one movie" if kind == "movie" else "photo"}. '
        'Return at least 4 and up to 10 short keywords, describing only clearly visible subjects, objects, setting, and actions. '
        'Use simple lowercase words or short phrases. Do not guess the location, date, people’s identities, '
        'or details that are not visible. Skip generic words such as photo, image, or movie, and skip these common '
        'clues: two people, smiling, jeans, window, close-up, man, woman, person, kissing, sky, shoes, black shirt, '
        'curly hair, building, sunlight, backpack, close together, buildings, t-shirt, water, beard, phone, flowers, '
        'green jacket, reflection, striped shirt, clouds, headphones, curtains, and hand. Keep specific terms such as '
        'Christmas tree, mirror, trees, and lights. Normalize plurals to singular forms. If the main subject is common, '
        'name specific visible details such as colors, clothing, accessories, background objects, or the setting so the '
        'result still has at least four distinct, useful clues. '
        'Respond as JSON with exactly one field: {"keywords":["..."]}.'
    )
    response = api_json('/api/chat', {
        'model': model,
        'stream': False,
        'format': {
            'type': 'object',
            'properties': {'keywords': {'type': 'array', 'items': {'type': 'string'}, 'minItems': 4, 'maxItems': 10}},
            'required': ['keywords'],
            'additionalProperties': False,
        },
        'think': False,
        'keep_alive': '10m',
        'options': {'temperature': 0, 'num_predict': 256},
        'messages': [{'role': 'user', 'content': prompt, 'images': images}],
    }, timeout=300)
    message = response.get('message', {})
    content = message.get('content', '').strip()
    if not content:
        thinking = message.get('thinking', '')
        reason = response.get('done_reason', 'unknown')
        raise RuntimeError(f'Ollama returned an empty final answer (reason={reason}, thinking_chars={len(thinking)}).')
    try:
        decoded = json.loads(content)
    except json.JSONDecodeError:
        # Preserve complete keyword strings if the model still truncates its JSON.
        matches = re.findall(r'"((?:\\.|[^"\\])*)"', content)
        values = []
        for value in matches:
            try:
                value = json.loads('"' + value + '"')
            except json.JSONDecodeError:
                continue
            if value != 'keywords':
                values.append(value)
        if not values:
            raise RuntimeError(f'Model returned invalid JSON: {content[:240]}')
        decoded = {'keywords': values}
    values = decoded.get('keywords', []) if isinstance(decoded, dict) else decoded
    if not isinstance(values, list):
        raise RuntimeError('Model response did not contain a keyword list.')
    result, seen = [], set()
    for value in values:
        if not isinstance(value, str):
            continue
        value = normalize_keyword(value.strip())[:80]
        if value and value not in IGNORED_KEYWORDS and value not in seen:
            result.append(value)
            seen.add(value)
        if len(result) == 10:
            break
    return result


def sidecar_path(media_path):
    return media_path.with_name(media_path.name + SIDECAR_SUFFIX)


def write_sidecar(media_path, record, model):
    payload = {**record, 'analyzer': f'Ollama local model {model} ({ANALYSIS_VERSION})'}
    target = sidecar_path(media_path)
    temporary = target.with_name(target.name + '.tmp')
    temporary.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    temporary.replace(target)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--photos', type=Path, default=DEFAULT_PHOTOS, help='photo tree (default: local-photos)')
    parser.add_argument('--model', default=os.environ.get('OLLAMA_MODEL', DEFAULT_MODEL), help='downloaded local Ollama model')
    parser.add_argument('--sidecar-output', type=Path, help='also copy finished sidecars into this mirrored folder tree')
    args = parser.parse_args()
    root = args.photos.expanduser().resolve()
    sidecar_output = args.sidecar_output.expanduser().resolve() if args.sidecar_output else None
    if sys.platform != 'darwin' or not shutil.which('xcrun') or not shutil.which('sips'):
        parser.error('This script requires macOS and Xcode Command Line Tools.')
    if not root.is_dir():
        parser.error(f'Photo folder not found: {root}')
    paths = sorted(p for p in root.rglob('*') if p.is_file() and p.suffix.lower() in MEDIA and not p.is_symlink())
    if not paths:
        parser.error('No supported images or movies found.')
    try:
        ollama_model_ready(args.model)
    except RuntimeError as exc:
        parser.error(str(exc))

    legacy_sidecars = list(root.rglob('_keywords.json'))
    for legacy in legacy_sidecars:
        legacy.unlink()
    if legacy_sidecars:
        print(f'Removed {len(legacy_sidecars)} old folder-level sidecars.', flush=True)

    print(f'Analyzing {len(paths)} local media files with {args.model}...', flush=True)
    analyzer = f'Ollama local model {args.model} ({ANALYSIS_VERSION})'
    records = {}
    completed = set()
    for path in paths:
        try:
            old = json.loads(sidecar_path(path).read_text(encoding='utf-8'))
        except (OSError, ValueError):
            old = {}
        if old.get('analyzer') == analyzer and old.get('keywords') and not old.get('analysisStatus'):
            records[path] = old
            completed.add(path)
            continue
        movie = path.suffix.lower() in {'.mov', '.mp4', '.m4v', '.avi', '.mkv'}
        record = dict(old)
        record.update({
            'file': path.name,
            'kind': 'movie' if movie else 'image',
            'contextKeywords': list(path.parent.relative_to(root).parts) or ['Uncategorized'],
            'analysisStatus': 'pending',
        })
        records[path] = record
        write_sidecar(path, record, args.model)

    pending = [path for path in paths if path not in completed]
    print(f'Resuming with {len(completed)} already complete; {len(pending)} remain.', flush=True)
    errors = 0
    with tempfile.TemporaryDirectory(prefix='local-keywords-') as working:
        working = Path(working)
        frame_helper = working / 'extract-movie-frames'
        subprocess.run(['xcrun', 'clang', '-O2', '-fobjc-arc', '-framework', 'Foundation',
                        '-framework', 'ImageIO', '-framework', 'AVFoundation', '-framework',
                        'CoreGraphics', '-framework', 'CoreMedia', str(ROOT / 'tools' / 'extract_movie_frames.m'),
                        '-o', str(frame_helper)], check=True)
        try:
            for number, path in enumerate(pending, 1):
                movie = path.suffix.lower() in {'.mov', '.mp4', '.m4v', '.avi', '.mkv'}
                record = records[path]
                previous_keywords = list(record.get('keywords', []))
                try:
                    if movie:
                        frame_dir = working / f'movie-{number}'
                        extracted = subprocess.run([str(frame_helper), str(path), str(frame_dir)],
                                                   capture_output=True, check=True, text=True)
                        image_paths = [line for line in extracted.stdout.splitlines() if line]
                        if not image_paths:
                            raise RuntimeError('Could not extract readable movie frames.')
                    else:
                        converted = working / f'image-{number}.jpg'
                        subprocess.run(['sips', '-s', 'format', 'jpeg', '-Z', '1280', str(path), '--out', str(converted)],
                                       capture_output=True, check=True)
                        image_paths = [str(converted)]
                    keywords = model_keywords(args.model, image_paths, record['kind'])
                    if keywords:
                        record['keywords'] = keywords
                        record.pop('analysisStatus', None)
                    else:
                        record['keywords'] = previous_keywords
                        record['analysisStatus'] = 'model returned no keywords'
                except (subprocess.CalledProcessError, RuntimeError, OSError, json.JSONDecodeError) as exc:
                    errors += 1
                    record['analysisStatus'] = f'error: {exc}'
                    print(f'[{number}/{len(pending)}] failed {path.name}: {exc}', file=sys.stderr, flush=True)
                write_sidecar(path, record, args.model)
                if number % 10 == 0 or number == len(pending):
                    print(f'[{number}/{len(pending)}] processed', flush=True)
        except KeyboardInterrupt:
            print('Interrupted. Completed items are saved; rerun this command to resume.', file=sys.stderr)
            raise SystemExit(130)

    successful = sum(bool(record.get('keywords')) and not record.get('analysisStatus') for record in records.values())
    print(f'Wrote {successful} successful per-file sidecars for {len(paths)} media files. Analysis errors this run: {errors}.')
    if sidecar_output:
        copied = 0
        for path in paths:
            source = sidecar_path(path)
            target = sidecar_output / source.relative_to(root)
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, target)
            copied += 1
        print(f'Copied {copied} sidecars to {sidecar_output}.', flush=True)


if __name__ == '__main__':
    os.umask(0o077)
    main()
