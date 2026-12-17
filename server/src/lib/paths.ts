import os from 'os';
import path from 'path';

export const serverRoot = path.resolve(__dirname, '..', '..');
export const uploadsDir = process.env.VERCEL
  ? path.join(os.tmpdir(), 'shopora-uploads')
  : path.join(serverRoot, 'uploads');