// 所有路径集中在这里。测试时用 HANDOFF_HOME 换掉家目录，绝不碰真实数据。
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const VERSION = '0.2.0';
export const DEFAULT_PORT = 17171;

export function homeDir() {
  return process.env.HANDOFF_HOME || os.homedir();
}

/** 用户的档案：~/AI-Handoff（看得见，可以直接打开改） */
export function dataDir() {
  return process.env.HANDOFF_DATA || path.join(homeDir(), 'AI-Handoff');
}

/** 程序本身：~/.ai-handoff */
export function appHome() {
  return process.env.HANDOFF_APP_HOME || path.join(homeDir(), '.ai-handoff');
}

/** 当前这份代码所在的仓库根目录 */
export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
