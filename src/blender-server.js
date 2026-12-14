import { execFile } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);
const script = fileURLToPath(new URL('../src/blender_convert.py', import.meta.url));
const limit = 64 * 1024 * 1024;
let active = 0;

function sendError(response, status, error) {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify({ error }));
}

export async function convertBlender(request, response, next) {
  const importing = request.url === '/api/import-blend';
  const exporting = request.url === '/api/export-blend';
  if (!importing && !exporting) return next();
  if (request.method !== 'POST') return sendError(response, 405, 'Use POST with a model file.');
  if (request.headers['content-type'] !== 'application/octet-stream') return sendError(response, 415, 'Send a binary model file.');
  if (Number(request.headers['content-length']) > limit) return sendError(response, 413, 'The model exceeds 64 MB.');
  if (active >= 2) return sendError(response, 503, 'Blender is busy. Try again in a moment.');
  active += 1;
  let directory;
  try {
    directory = await mkdtemp(join(tmpdir(), 'formroom-blender-'));
    const input = join(directory, importing ? 'input.blend' : 'input.glb');
    const output = join(directory, importing ? 'output.glb' : 'output.blend');
    let received = 0;
    const guard = new Transform({ transform(chunk, _, callback) {
      received += chunk.length;
      if (received > limit) callback(Object.assign(new Error('File limit reached'), { code: 'SIZE_LIMIT' }));
      else callback(null, chunk);
    } });
    await pipeline(request, guard, createWriteStream(input, { flags: 'wx' }));
    const args = ['-b', '--factory-startup', '--disable-autoexec', '--threads', '2', '--python-exit-code', '1'];
    if (importing) args.push(input);
    args.push('--python', script, '--', importing ? 'export-glb' : 'export-blend', input, output);
    await run('blender', args, { timeout: 95000, cwd: directory, maxBuffer: 1024 * 1024, env: { ...process.env, BLENDER_USER_CONFIG: directory, BLENDER_USER_SCRIPTS: directory } });
    const data = await readFile(output);
    response.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': data.length, 'Cache-Control': 'no-store' });
    response.end(data);
  } catch (error) {
    if (error.code === 'ENOENT' && error.path === 'blender') sendError(response, 503, 'Blender is unavailable on this server.');
    else if (error.code === 'SIZE_LIMIT') sendError(response, 413, 'The model exceeds 64 MB.');
    else sendError(response, 422, importing ? 'Blender could not read or convert this scene.' : 'Blender could not create the file.');
  } finally {
    active -= 1;
    if (directory) await rm(directory, { recursive: true, force: true }).catch(() => {});
  }
}
