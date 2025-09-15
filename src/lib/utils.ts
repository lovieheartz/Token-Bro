import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import { Keypair } from "@solana/web3.js"
import bs58 from "bs58"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function loadTradeWalletKeypair(): Keypair {
  const privKeyB58 = process.env.TRADE_WALLET_PRIVATE_KEY_B58
  if (!privKeyB58) {
    throw new Error("TRADE_WALLET_PRIVATE_KEY_B58 environment variable is not defined")
  }
  let secretKey: Uint8Array
  try {
    secretKey = bs58.decode(privKeyB58)
  } catch {
    throw new Error("Failed to decode TRADE_WALLET_PRIVATE_KEY_B58 as Base58 string")
  }
  return Keypair.fromSecretKey(secretKey)
}

export function formatQuantity(value: unknown): string {
  // Convert to number if possible
  const num = typeof value === 'string' ? parseFloat(value) : Number(value);
  
  // Handle invalid numbers
  if (isNaN(num)) {
    console.error(`Invalid quantity value: ${String(value)}`);
    return '0.00';
  }
  
  // Format to 5 decimal places
  const formatted = num.toFixed(5);
  
  // Remove trailing zeros
  const result = formatted.replace(/\.?0+$/, '');
  
  // Ensure at least 2 decimal places for whole numbers
  if (!result.includes('.')) {
    return result + '.00';
  }
  
  // Add trailing zero if only one decimal place
  const decimalPart = result.split('.')[1];
  if (decimalPart.length === 1) {
    return result + '0';
  }
  
  return result;
}
