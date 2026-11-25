export interface SpellLanguages {
  readonly available: boolean;
  readonly languages: readonly string[];
  readonly selected: string | null;
  readonly guidance: string | null;
}

export interface SpellStatus {
  readonly available: boolean;
  readonly language: string | null;
  readonly guidance: string | null;
}

export interface SpellService {
  languages(): Promise<SpellLanguages>;
  setLanguage(language: string): Promise<SpellStatus>;
  check(words: readonly string[]): Promise<readonly string[]>;
  suggest(word: string): Promise<readonly string[]>;
}
