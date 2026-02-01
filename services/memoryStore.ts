import { Message } from '../types';

class MemoryStore {
  private memory: Message[] = [];

  add(message: Message) {
    this.memory.push(message);
    this.prune();
  }

  getContext(): Message[] {
    return [...this.memory];
  }

  clear() {
    this.memory = [];
  }

  private prune() {
    if (this.memory.length > 40) {
      this.memory = this.memory.slice(-40);
    }
  }
}

export const memoryStore = new MemoryStore();