import dgram from 'node:dgram';
import os from 'node:os';

export function startDiscoveryResponder(getPort: () => number): () => void {
  const socket = dgram.createSocket('udp4');
  socket.on('error', () => {
    // non-fatal if UDP 4748 is already bound
  });
  socket.on('message', (msg, rinfo) => {
    if (msg.toString().trim() === 'REGULAR_PAD_DISCOVER') {
      const payload = JSON.stringify({
        service: 'Regular Pad',
        version: '1.0.0',
        hostname: os.hostname(),
        port: getPort()
      });
      socket.send(payload, rinfo.port, rinfo.address);
    }
  });
  try {
    socket.bind(4748);
  } catch {
    // ignore bind failure
  }
  return () => {
    try {
      socket.close();
    } catch {
      // ignore
    }
  };
}
