import { spawn } from 'node:child_process';

const children = [
  spawn('pnpm', ['mock-server'], { stdio: 'inherit', shell: true }),
  spawn('pnpm', ['--filter', '@iot-terminal/web', 'dev'], { stdio: 'inherit', shell: true }),
];

let exiting = false;

for (const child of children) {
  child.on('exit', (code) => {
    if (exiting) return;
    exiting = true;

    for (const sibling of children) {
      if (sibling.pid && sibling.exitCode === null) sibling.kill('SIGTERM');
    }

    process.exit(code ?? 0);
  });
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (exiting) return;
    exiting = true;

    for (const child of children) {
      if (child.pid && child.exitCode === null) child.kill(signal);
    }

    process.exit(0);
  });
}
