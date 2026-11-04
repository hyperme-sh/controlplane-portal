export type InjectedEthereum = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
};

export function getInjectedEthereum(): InjectedEthereum | null {
  if (typeof window === "undefined") return null;
  const eth = (window as Window & { ethereum?: InjectedEthereum }).ethereum;
  return eth ?? null;
}

function asAddress(value: unknown): string {
  if (typeof value !== "string" || !/^0x[a-fA-F0-9]{40}$/.test(value)) {
    throw new Error("Wallet did not return an address");
  }
  return value;
}

function asChainId(value: unknown): number {
  if (typeof value === "number" && Number.isInteger(value) && value >= 1) {
    return value;
  }
  if (typeof value === "string" && value.trim()) {
    const n = value.startsWith("0x") ? Number.parseInt(value, 16) : Number(value);
    if (Number.isInteger(n) && n >= 1) return n;
  }
  throw new Error("Wallet did not return a chain id");
}

export async function requestWalletAccount(
  eth: InjectedEthereum
): Promise<{ address: string; chainId: number }> {
  const accounts = await eth.request({ method: "eth_requestAccounts" });
  if (!Array.isArray(accounts) || accounts.length === 0) {
    throw new Error("Wallet returned no accounts");
  }
  const address = asAddress(accounts[0]);
  const chainId = asChainId(await eth.request({ method: "eth_chainId" }));
  return { address, chainId };
}

export async function personalSignMessage(
  eth: InjectedEthereum,
  address: string,
  message: string
): Promise<string> {
  const sig = await eth.request({
    method: "personal_sign",
    params: [message, address],
  });
  if (typeof sig !== "string" || !sig.trim()) {
    throw new Error("Wallet did not return a signature");
  }
  return sig;
}
