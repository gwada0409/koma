import fs from 'node:fs';
import path from 'node:path';
import selfsigned from 'selfsigned';
import { CERTS_DIR, ensureDataDirs, getLanIp } from './paths.js';

export interface TlsCredentials {
  key: string;
  cert: string;
  certPath: string;
}

/**
 * Ensures a valid local HTTPS certificate exists for localhost + current LAN IP.
 * Automatically regenerates if the laptop moves to a new Wi-Fi network with a new IP.
 * If custom-cert.pem & custom-key.pem exist in data/certs/, those are used instead (e.g. mkcert).
 */
export async function ensureLocalTlsCredentials(): Promise<TlsCredentials> {
  ensureDataDirs();

  const customCertPath = path.join(CERTS_DIR, 'custom-cert.pem');
  const customKeyPath = path.join(CERTS_DIR, 'custom-key.pem');
  if (fs.existsSync(customCertPath) && fs.existsSync(customKeyPath)) {
    return {
      cert: fs.readFileSync(customCertPath, 'utf8'),
      key: fs.readFileSync(customKeyPath, 'utf8'),
      certPath: customCertPath
    };
  }

  const lanIp = getLanIp();
  const certPath = path.join(CERTS_DIR, 'koma-cert.pem');
  const keyPath = path.join(CERTS_DIR, 'koma-key.pem');
  const ipMarkerPath = path.join(CERTS_DIR, 'cert-ip.txt');

  const savedIp = fs.existsSync(ipMarkerPath) ? fs.readFileSync(ipMarkerPath, 'utf8').trim() : '';
  if (fs.existsSync(certPath) && fs.existsSync(keyPath) && savedIp === lanIp) {
    return {
      cert: fs.readFileSync(certPath, 'utf8'),
      key: fs.readFileSync(keyPath, 'utf8'),
      certPath
    };
  }

  const altNames: Array<{ type: number; value?: string; ip?: string }> = [
    { type: 2, value: 'localhost' },
    { type: 7, ip: '127.0.0.1' }
  ];
  if (lanIp && lanIp !== '127.0.0.1') {
    altNames.push({ type: 7, ip: lanIp });
  }

  const attrs = [{ name: 'commonName', value: 'Koma Local Studio Hub' }];
  const generated = await selfsigned.generate(attrs, {
    keySize: 2048,
    days: 365,
    algorithm: 'sha256',
    extensions: [
      {
        name: 'basicConstraints',
        cA: true
      },
      {
        name: 'keyUsage',
        keyCertSign: true,
        digitalSignature: true,
        keyEncipherment: true
      },
      {
        name: 'extKeyUsage',
        serverAuth: true
      },
      {
        name: 'subjectAltName',
        altNames
      }
    ]
  } as any);

  fs.writeFileSync(certPath, generated.cert, 'utf8');
  fs.writeFileSync(keyPath, generated.private, 'utf8');
  fs.writeFileSync(ipMarkerPath, lanIp, 'utf8');

  return {
    cert: generated.cert,
    key: generated.private,
    certPath
  };
}
