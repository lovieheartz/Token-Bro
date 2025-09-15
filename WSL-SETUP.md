# WSL Solana Setup Guide

## Issue: `solana-test-validator: command not found`

You have Solana CLI installed in WSL, but you're missing the complete Solana tool suite that includes `solana-test-validator`.

## Quick Fix Options

### Option 1: Install Complete Solana Tools in WSL (Recommended)

Run the automated setup script:

```bash
npm run setup:wsl-solana
```

Or manually in WSL:

```bash
# Run in WSL terminal
wsl bash scripts/setup-wsl-solana.sh
```

### Option 2: Manual Installation in WSL

```bash
# Open WSL terminal and run:
curl -sSfL https://release.solana.com/v1.18.17/install | sh

# Add to PATH
echo 'export PATH="/home/$USER/.local/share/solana/install/active_release/bin:$PATH"' >> ~/.bashrc

# Reload PATH
source ~/.bashrc

# Verify installation
solana --version
solana-test-validator --version
```

### Option 3: Use Devnet Instead of Local Validator

If you prefer to use Solana's devnet instead of running a local validator:

```bash
# Update .env.local
SOLANA_RPC_URL=https://api.devnet.solana.com
```

Then get free devnet SOL from the faucet:
```bash
wsl solana airdrop 2 --url devnet
```

## Verification Steps

After installation, verify everything works:

```bash
# Check Solana CLI
wsl solana --version

# Check test validator
wsl solana-test-validator --version

# Check keygen
wsl solana-keygen --version

# Test validator startup (run in background)
wsl solana-test-validator --reset --quiet &
```

## Troubleshooting

### If PATH issues persist:

```bash
# Add to your shell profile manually
wsl echo 'export PATH="/home/$USER/.local/share/solana/install/active_release/bin:$PATH"' >> ~/.bashrc
wsl source ~/.bashrc
```

### If installation fails:

1. **Update WSL**: `wsl --update`
2. **Check internet connection** in WSL: `wsl ping google.com`
3. **Try different install method**:
   ```bash
   wsl sh -c "$(curl -sSfL https://release.solana.com/stable/install)"
   ```

### Alternative: Run validator directly

If you can't get `solana-test-validator` working, you can use devnet:

```bash
# In .env.local, change to:
SOLANA_RPC_URL=https://api.devnet.solana.com

# Then airdrop devnet SOL to your wallets:
wsl solana airdrop 5 EEGqKNyiCjvXvAGjUntB52cXWrcF1w1EbwJ4wRvc5VMi --url devnet
wsl solana airdrop 2 CwgQ97fvQBf7V46CrF6ZTf77d8z7AxQD1ELFEqWYkSiY --url devnet
```

## Next Steps After Setup

1. **Verify installation**: `wsl solana-test-validator --version`
2. **Start validator**: `npm run anchor:localnet`
3. **Fund wallets**: `npm run wallets:generate` (will auto-fund when validator is running)
4. **Run tests**: `npm test`

## Common Commands

```bash
# Start local validator
npm run anchor:localnet

# Check wallet balances
npm run solana:balance

# Airdrop SOL
npm run solana:airdrop

# View validator logs
npm run solana:logs

# Generate new wallets
npm run wallets:generate
```

This should resolve the `command not found` error and get your testing environment fully operational!