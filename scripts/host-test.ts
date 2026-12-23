import {spawnSync} from 'node:child_process';
import {randomInt} from 'node:crypto';
import {endianness} from 'node:os';
import {parseArgs} from 'node:util';

const HEADER_SIZE = 4;
const IS_LITTLE_ENDIAN = endianness() === 'LE';
const USAGE = `Usage:
  npm run host-test -- <type> [broker] [clientId]
  npm run host-test -- --type <type> [--broker <url>] [--clientId <id>]`;

interface HostRequest {
  id: string;
  type: string;
  connection?: {
    broker?: string;
    clientId?: string;
  };
  topic?: string;
  payload?: string;
}

function encodeRequest(request: HostRequest): Buffer {
  const body = Buffer.from(JSON.stringify(request), 'utf8');
  const header = Buffer.alloc(HEADER_SIZE);
  if (IS_LITTLE_ENDIAN) {
    header.writeUInt32LE(body.length);
  } else {
    header.writeUInt32BE(body.length);
  }
  return Buffer.concat([header, body]);
}

function main(): void {
  const {values, positionals} = parseArgs({
    allowPositionals: true,
    options: {
      type: {type: 'string'},
      broker: {type: 'string'},
      clientId: {type: 'string'},
      help: {type: 'boolean', short: 'h'},
    },
  });

  if (values.help) {
    console.log(USAGE);
    return;
  }
  if (positionals.length > 3 ||
      (positionals.length > 0 && Object.keys(values).length > 0)) {
    throw new Error(USAGE);
  }

  const [type, broker, clientId] = positionals.length > 0
    ? positionals
    : [values.type, values.broker, values.clientId];
  if (!type) {
    throw new Error(USAGE);
  }

  const requests: HostRequest[] = [{
    id: 'host-test',
    type: type === 'publish' ? 'connect' : type,
    connection: {broker, clientId},
  }];
  if (type === 'publish') {
    requests.push({
      id: 'host-test-publish',
      type: 'publish',
      topic: 'test/random',
      payload: String(randomInt(65536)),
    });
  }

  const result = spawnSync('go', ['-C', 'host', 'run', '.'], {
    input: Buffer.concat(requests.map(encodeRequest)),
    stdio: ['pipe', 'pipe', 'inherit'],
    maxBuffer: 2 * 1024 * 1024,
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(`host exited with ${result.signal ?? result.status}`);
  }

  const output = result.stdout;
  let offset = 0;
  for (const request of requests) {
    if (output.length - offset < HEADER_SIZE) {
      throw new Error('incomplete host response header');
    }
    const size = IS_LITTLE_ENDIAN
      ? output.readUInt32LE(offset)
      : output.readUInt32BE(offset);
    const bodyStart = offset + HEADER_SIZE;
    offset = bodyStart + size;
    if (offset > output.length) {
      throw new Error('host response length does not match its header');
    }

    const json = output.toString('utf8', bodyStart, offset);
    const reply: unknown = JSON.parse(json);
    if (typeof reply !== 'object' || reply === null || !('ok' in reply) ||
        typeof reply.ok !== 'boolean') {
      throw new Error('host response is missing a boolean ok field');
    }
    if (!('id' in reply) || reply.id !== request.id) {
      throw new Error(`expected a host response for ${request.id}`);
    }
    if (!reply.ok) {
      process.exitCode = 1;
    }
    if (request.type === 'publish' && reply.ok) {
      console.log(JSON.stringify({
        ...reply,
        topic: request.topic,
        payload: request.payload,
      }));
    } else {
      console.log(json);
    }
  }
  if (offset !== output.length) {
    throw new Error('unexpected data after the host responses');
  }
}

try {
  main();
} catch (error) {
  console.error('host-test:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
