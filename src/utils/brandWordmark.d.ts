export type BrandWordmarkKind = "google" | "apple" | "moodle";

export type BrandTextSegment =
  | { type: "text"; text: string }
  | { type: "brand"; brand: BrandWordmarkKind; text: string };

export declare const GOOGLE_LETTER_COLOR_VARS: readonly string[];

export declare function tokenizeBrandText(text: string): BrandTextSegment[];
