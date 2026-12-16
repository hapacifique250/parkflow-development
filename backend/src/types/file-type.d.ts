declare module "file-type" {
  export interface FileTypeResult {
    ext: string;
    mime: string;
  }

  export function fileTypeFromBuffer(
    input: Uint8Array
  ): Promise<FileTypeResult | undefined>;
}
