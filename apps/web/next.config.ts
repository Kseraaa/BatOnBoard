import path from 'node:path';
import type { NextConfig } from 'next';

const config: NextConfig = {
  // e2e ใช้โฟลเดอร์แยก จะได้รัน next dev สองตัวพร้อมกันได้
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  // package ใน monorepo export ซอร์ส TypeScript ตรง ๆ
  transpilePackages: [
    '@batonboard/boss',
    '@batonboard/engine',
    '@batonboard/poets',
    '@batonboard/protocol',
    '@batonboard/spyfall',
    '@batonboard/ui',
    '@batonboard/werewolf',
  ],
  turbopack: {
    root: path.join(import.meta.dirname, '../..'),
  },
};

export default config;
