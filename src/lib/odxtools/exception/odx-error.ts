/** Base error for all ODX parsing / encoding / decoding failures. */
export class OdxError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OdxError";
  }
}

export class EncodeError extends OdxError {
  constructor(message: string) {
    super(message);
    this.name = "EncodeError";
  }
}

export class DecodeError extends OdxError {
  constructor(message: string) {
    super(message);
    this.name = "DecodeError";
  }
}

export class OdxLinkError extends OdxError {
  constructor(message: string) {
    super(message);
    this.name = "OdxLinkError";
  }
}
