import { NextRequest, NextResponse } from "next/server";
import axios from "axios";

const JUPITER_API_URL = "https://quote-api.jup.ag/v6";

const TOKENS = {
  SOL: { mint: "So11111111111111111111111111111111111111112", decimals: 9 },
  USDC: { mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", decimals: 6 },
  USDT: { mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", decimals: 6 },
  RAY: { mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", decimals: 6 },
};

function getTokenInfo(token: string) {
  return (TOKENS as Record<string, { mint: string; decimals: number }>)[token] || { mint: token, decimals: 6 };
}

async function getMarketPrice(inputToken: string, outputToken: string, maxRetries = 5, initialDelay = 1000) {
  let retries = 0;
  let delay = initialDelay;
  
  while (retries < maxRetries) {
    try {
      const inputInfo = getTokenInfo(inputToken);
      const outputInfo = getTokenInfo(outputToken);
      const amount = 1 * 10 ** inputInfo.decimals;
      const url = `${JUPITER_API_URL}/quote?inputMint=${inputInfo.mint}&outputMint=${outputInfo.mint}&amount=${amount}&slippageBps=50`;
      
      console.log(`[PRICE] Fetching price (attempt ${retries + 1}/${maxRetries}): ${inputToken} → ${outputToken}`);
      
      const { data } = await axios.get(url);
      
      if (!data || !data.outAmount) {
        throw new Error("Invalid response from Jupiter API");
      }
      
      const price = data.outAmount / (10 ** outputInfo.decimals);
      console.log(`[PRICE] Price obtained: 1 ${inputToken} = ${price} ${outputToken}`);
      
      return {
        price,
        timestamp: new Date().toISOString()
      };
    } catch (error) {
      retries++;
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      
      if (retries >= maxRetries) {
        console.error(`[PRICE] Failed to fetch price after ${maxRetries} attempts:`, errorMessage);
        throw error;
      }
      
      console.log(`[PRICE] Attempt ${retries} failed. Retrying in ${delay}ms...`);
      await new Promise(resolve => setTimeout(resolve, delay));
      
      delay = Math.min(delay * 2 + Math.random() * 500, 10000);
    }
  }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ inputToken: string; outputToken: string }> }
) {
  try {
    const { inputToken, outputToken } = await params;
    
    console.log(`[PRICE] Price request: ${inputToken} → ${outputToken}`);
    // If input and output tokens are identical, return price 1 immediately
    if (inputToken === outputToken) {
      return NextResponse.json({ price: 1 });
    }
    
    // Skip validation to support dynamic mint addresses
    
    const result = await getMarketPrice(inputToken, outputToken);
    if (!result) {
      return NextResponse.json(
        { error: "Failed to fetch price" },
        { status: 500 }
      );
    }
    
    console.log(`[PRICE] Price response: 1 ${inputToken} = ${result.price} ${outputToken}`);
    
    return NextResponse.json({ price: result.price });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error(`[PRICE] Error:`, errorMessage);
    return NextResponse.json(
      { error: errorMessage },
      { status: 500 }
    );
  }
}