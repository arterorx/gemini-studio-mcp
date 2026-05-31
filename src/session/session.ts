export class Session {
  private lastImageId: string | null = null;
  setLastImageId(id: string): void { this.lastImageId = id; }
  getLastImageId(): string | null { return this.lastImageId; }
}
