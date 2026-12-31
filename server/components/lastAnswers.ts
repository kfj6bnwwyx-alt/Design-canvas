// The last answers given, by what was asked, so going back to something asks nothing again.

export class LastAnswers<T> {
  private readonly kept = new Map<string, T>();

  constructor(private readonly most: number) {}

  get(key: string): T | undefined {
    return this.kept.get(key);
  }

  set(key: string, answer: T): void {
    this.kept.delete(key);
    this.kept.set(key, answer);
    const [oldest] = this.kept.keys();
    if (this.kept.size > this.most) this.kept.delete(oldest);
  }

  clear(): void {
    this.kept.clear();
  }
}
