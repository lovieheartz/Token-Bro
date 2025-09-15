#!/bin/bash

echo "🔧 Setting up Solana CLI Tools in WSL"
echo "===================================="

# Function to check if command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# Check current Solana installation
echo "📋 Checking current Solana installation..."
if command_exists solana; then
    echo "✅ Solana CLI found: $(solana --version)"
else
    echo "❌ Solana CLI not found"
fi

if command_exists solana-test-validator; then
    echo "✅ Solana test validator found"
else
    echo "❌ Solana test validator not found - this needs to be installed"
fi

# Check PATH
echo "📋 Current PATH includes:"
echo $PATH | tr ':' '\n' | grep -E "(solana|\.local)" || echo "❌ No Solana paths found in PATH"

# Install/Update Solana
echo ""
echo "🚀 Installing/Updating Solana CLI Tools..."
echo "This will install the complete Solana tool suite including solana-test-validator"

# Download and install Solana
curl -sSfL https://release.solana.com/v1.18.17/install | sh

# Add to PATH for current session
export PATH="/home/$USER/.local/share/solana/install/active_release/bin:$PATH"

# Add to shell profile for permanent PATH
echo "📝 Adding Solana to PATH in shell profiles..."

# Add to .bashrc
if [ -f ~/.bashrc ]; then
    if ! grep -q "solana" ~/.bashrc; then
        echo 'export PATH="/home/$USER/.local/share/solana/install/active_release/bin:$PATH"' >> ~/.bashrc
        echo "✅ Added to ~/.bashrc"
    else
        echo "✅ Already in ~/.bashrc"
    fi
fi

# Add to .profile
if [ -f ~/.profile ]; then
    if ! grep -q "solana" ~/.profile; then
        echo 'export PATH="/home/$USER/.local/share/solana/install/active_release/bin:$PATH"' >> ~/.profile
        echo "✅ Added to ~/.profile"
    else
        echo "✅ Already in ~/.profile"
    fi
fi

# Add to .zshrc if it exists
if [ -f ~/.zshrc ]; then
    if ! grep -q "solana" ~/.zshrc; then
        echo 'export PATH="/home/$USER/.local/share/solana/install/active_release/bin:$PATH"' >> ~/.zshrc
        echo "✅ Added to ~/.zshrc"
    else
        echo "✅ Already in ~/.zshrc"
    fi
fi

# Source the updated PATH
source ~/.bashrc 2>/dev/null || true
source ~/.profile 2>/dev/null || true

echo ""
echo "🔍 Verifying installation..."

# Check if commands are now available
if command_exists solana; then
    echo "✅ Solana CLI: $(solana --version)"
else
    echo "❌ Solana CLI still not found"
fi

if command_exists solana-test-validator; then
    echo "✅ Solana test validator: $(solana-test-validator --version 2>/dev/null || echo 'available')"
else
    echo "❌ Solana test validator still not found"
fi

if command_exists solana-keygen; then
    echo "✅ Solana keygen available"
fi

# Set default configuration
echo ""
echo "⚙️ Setting up default Solana configuration..."
solana config set --url localhost
echo "✅ Configured Solana to use localhost"

# Create a default keypair if one doesn't exist
if [ ! -f ~/.config/solana/id.json ]; then
    echo "🔑 Creating default keypair..."
    solana-keygen new --no-bip39-passphrase --silent --outfile ~/.config/solana/id.json
    echo "✅ Default keypair created"
else
    echo "✅ Default keypair already exists"
fi

echo ""
echo "🎉 Setup complete!"
echo ""
echo "📋 Next steps:"
echo "1. Close and reopen your terminal (or run: source ~/.bashrc)"
echo "2. Test the installation: solana --version"
echo "3. Test the validator: solana-test-validator --version"
echo "4. Start validator: solana-test-validator --reset --quiet"
echo ""
echo "💡 If you still have issues, try:"
echo "   export PATH=\"/home/\$USER/.local/share/solana/install/active_release/bin:\$PATH\""