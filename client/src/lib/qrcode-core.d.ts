// Types for the one internal module of the `qrcode` package that we import.
declare module "qrcode/lib/core/qrcode" {
  export function create(
    text: string,
    options?: { errorCorrectionLevel?: "L" | "M" | "Q" | "H"; version?: number; maskPattern?: number },
  ): { version: number; modules: { size: number; data: Uint8Array } };
}
