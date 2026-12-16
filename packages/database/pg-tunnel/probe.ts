// Probes for tunnel.test.sh, run with Node's type stripping in a container on the test network so connections reach the
// tunnel directly, not through a host port proxy. Certificates are under /certs (tunnel.test.sh makes them).
//
//   startup <host> <port> [<cert dir> <name>]  TLS to the server frontend (with <dir>/<name>.crt and .key when given),
//                                               then a Postgres startup message: prints ok when Postgres answers
//   flood <host> <port> <count>                 holds <count> plain TCP connections that never start TLS, and reports
//                                               whether a verified client is served while they are held and after
//   concurrent <host> <port> <count> <seconds>  <count> verified clients at once, each running pg_sleep(<seconds>)
import { readFileSync } from 'node:fs';
import net from 'node:net';
import tls from 'node:tls';

const SERVER_NAME = 'sdg-pg-tunnel';
const TARGET = '/certs/a';

interface Identity {
  dir: string;
  name: string;
}

const verified: Identity = { dir: TARGET, name: 'client' };

const startupMessage = (): Buffer => {
  const params = Buffer.from('user\0postgres\0database\0postgres\0\0');
  const message = Buffer.alloc(8 + params.length);
  message.writeInt32BE(message.length, 0);
  message.writeInt32BE(196608, 4); // protocol 3.0
  params.copy(message, 8);
  return message;
};

const queryMessage = (sql: string): Buffer => {
  const body = Buffer.from(`${sql}\0`);
  const message = Buffer.alloc(5 + body.length);
  message.write('Q', 0);
  message.writeInt32BE(4 + body.length, 1);
  body.copy(message, 5);
  return message;
};

// Connects, sends the startup message (and a query once ready), resolves with the outcome, never rejects.
const session = (
  host: string,
  port: number,
  identity: Identity | undefined,
  sql: string | undefined,
  timeoutMs: number,
) =>
  new Promise<string>((resolve) => {
    const socket = tls.connect({
      host,
      port,
      servername: SERVER_NAME,
      ca: readFileSync(`${TARGET}/ca.crt`),
      checkServerIdentity: (name, cert) => tls.checkServerIdentity(name, cert),
      ...(identity && {
        cert: readFileSync(`${identity.dir}/${identity.name}.crt`),
        key: readFileSync(`${identity.dir}/${identity.name}.key`),
      }),
    });
    let received = Buffer.alloc(0);
    let queried = false;
    const finish = (outcome: string) => {
      clearTimeout(timer);
      socket.destroy();
      resolve(outcome);
    };
    const timer = setTimeout(() => finish('refused: timed out'), timeoutMs);
    socket.on('secureConnect', () => socket.write(startupMessage()));
    socket.on('data', (chunk: Buffer) => {
      received = Buffer.concat([received, chunk]);
      if (received[0] !== 'R'.charCodeAt(0))
        return finish(`refused: answered ${String.fromCharCode(received[0] ?? 0)}`);
      if (!sql) return finish('ok');
      // ReadyForQuery ('Z', length 5, status): once after startup, again after the query
      const ready = received.toString('latin1').split('Z\0\0\0\x05').length - 1;
      if (ready >= 1 && !queried) {
        queried = true;
        socket.write(queryMessage(sql));
      } else if (ready >= 2) {
        finish('ok');
      }
    });
    socket.on('error', (error: Error) => finish(`refused: ${error.message}`));
    socket.on('close', () => finish('refused: closed'));
  });

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const flood = async (host: string, port: number, count: number) => {
  const sockets = Array.from({ length: count }, () => net.connect({ host, port }));
  const closed = new Set<net.Socket>();
  for (const socket of sockets) {
    socket.on('error', () => closed.add(socket));
    socket.on('close', () => closed.add(socket));
  }
  await sleep(1000);
  console.log(`holding ${count - closed.size}`);
  const during = await session(host, port, verified, undefined, 2000);
  console.log(`served while held: ${during}`);
  // timeout client-hs is 5 s from each accept; the backlog's connections are accepted as slots free
  await sleep(6000);
  console.log(`closed by the tunnel: ${closed.size}`);
  console.log(`served after: ${await session(host, port, verified, undefined, 5000)}`);
  for (const socket of sockets) socket.destroy();
};

const main = async () => {
  const [command, host = '', portText = '', ...rest] = process.argv.slice(2);
  const port = Number(portText);
  if (command === 'startup') {
    const [dir, name] = rest;
    console.log(await session(host, port, dir && name ? { dir, name } : undefined, undefined, 5000));
  } else if (command === 'flood') {
    await flood(host, port, Number(rest[0]));
  } else if (command === 'concurrent') {
    const [count = '0', seconds = '0'] = rest;
    const outcomes = await Promise.all(
      Array.from({ length: Number(count) }, () =>
        session(host, port, verified, `select pg_sleep(${Number(seconds)})`, 30000),
      ),
    );
    console.log(`succeeded ${outcomes.filter((outcome) => outcome === 'ok').length} of ${count}`);
  } else {
    throw new Error(`unknown command: ${command}`);
  }
};

process.on('unhandledRejection', (error) => {
  console.error('probe failed:', error);
  process.exit(1);
});
await main();
