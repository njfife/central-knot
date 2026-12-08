import type { FileSystem } from 'typescript/unstable/fs';

export interface PromiseCoercionFinding {
  file: string;
  line: number;
  column: number;
  text: string;
}

export function checkPromiseCoercions(
  files: readonly string[],
  options?: { cwd?: string; fs?: FileSystem },
): Promise<PromiseCoercionFinding[]>;
