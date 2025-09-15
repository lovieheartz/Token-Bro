interface PhantomProvider {
  isPhantom?: boolean;
  isConnected?: boolean;
  connect(options?: { onlyIfTrusted?: boolean }): Promise<{ publicKey: { toString(): string } }>;
  disconnect(): Promise<void>;
  on(event: string, callback: (args?: unknown) => void): void;
  removeListener(event: string, callback: (args?: unknown) => void): void;
  request(method: string, params?: unknown): Promise<unknown>;
  signTransaction(transaction: unknown): Promise<unknown>;
  publicKey?: { toString(): string };
}

declare global {
  interface Window {
    solana?: PhantomProvider;
    phantom?: {
      solana?: PhantomProvider;
    };
  }
}

export {};