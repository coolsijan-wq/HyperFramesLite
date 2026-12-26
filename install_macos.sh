#!/usr/bin/env bash
# ==============================================================================
# HyperFrames Lite — macOS Installer for DaVinci Resolve Studio 21.0.4
# Target hardware: Apple Silicon Mac (M1/M2/M3/M4) running DaVinci Resolve Studio
# ==============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

PLUGIN_SRC="$SCRIPT_DIR/plugin/HyperFramesLite"
TEMPLATES_SRC="$SCRIPT_DIR/templates/Edit/Titles/HyperFramesLite"

PLUGIN_DEST_ROOT="/Library/Application Support/Blackmagic Design/DaVinci Resolve/Workflow Integration Plugins"
PLUGIN_DEST="$PLUGIN_DEST_ROOT/HyperFramesLite"

TEMPLATES_DEST_ROOT="$HOME/Library/Application Support/Blackmagic Design/DaVinci Resolve/Fusion/Templates/Edit/Titles"
TEMPLATES_DEST="$TEMPLATES_DEST_ROOT/HyperFramesLite"

SDK_NODE_PRIMARY="/Library/Application Support/Blackmagic Design/DaVinci Resolve/Developer/Workflow Integrations/Examples/SamplePromisePlugin/WorkflowIntegration.node"
SDK_NODE_FALLBACK="/Library/Application Support/Blackmagic Design/DaVinci Resolve/Developer/Workflow Integrations/Examples/SamplePlugin/WorkflowIntegration.node"

echo "========================================================"
echo "  HyperFrames Lite Installer (DaVinci Resolve Studio 21)"
echo "========================================================"
echo ""
echo "1) Workflow Integration Plugin destination (requires sudo on macOS):"
echo "   $PLUGIN_DEST"
echo ""
echo "2) Fusion Title Macros destination:"
echo "   $TEMPLATES_DEST"
echo ""

read -r -p "Proceed with installation? [y/N] " REPLY
if [[ ! "$REPLY" =~ ^[Yy]$ ]]; then
  echo "Installation cancelled."
  exit 0
fi

# 1. Install Fusion Title Macro .setting files (User Library — no sudo required)
echo ""
echo "-> Installing 3 Fusion Title macros to user Templates..."
mkdir -p "$TEMPLATES_DEST"
cp -f "$TEMPLATES_SRC/"*.setting "$TEMPLATES_DEST/"
echo "   Installed:"
ls -1 "$TEMPLATES_DEST"/*.setting

# 2. Install Workflow Integration Plugin (System /Library — requires sudo)
echo ""
echo "-> Installing HyperFramesLite Workflow Integration Plugin (sudo password may be requested)..."
sudo mkdir -p "$PLUGIN_DEST"
sudo cp -Rf "$PLUGIN_SRC/"* "$PLUGIN_DEST/"

# 3. Copy official macOS arm64/universal WorkflowIntegration.node from Resolve Studio SDK
if [[ -f "$SDK_NODE_PRIMARY" ]]; then
  sudo cp -f "$SDK_NODE_PRIMARY" "$PLUGIN_DEST/WorkflowIntegration.node"
  echo "   Copied WorkflowIntegration.node from SamplePromisePlugin."
elif [[ -f "$SDK_NODE_FALLBACK" ]]; then
  sudo cp -f "$SDK_NODE_FALLBACK" "$PLUGIN_DEST/WorkflowIntegration.node"
  echo "   Copied WorkflowIntegration.node from SamplePlugin."
else
  echo "   Note: WorkflowIntegration.node not found at standard SDK path; main.js will search on launch."
fi

# Ensure readable permissions for DaVinci Resolve Studio
sudo chmod -R a+rX "$PLUGIN_DEST"

echo ""
echo "✅ Installation complete!"
echo "Next steps:"
echo "  1. Fully quit and relaunch DaVinci Resolve Studio 21.0.4."
echo "  2. Open a project and timeline on the Edit Page."
echo "  3. On the timeline track header, patch orange [V1] to V2 (Option+2) so titles drop onto Video 2."
echo "  4. Open Workspace > Workflow Integrations > HyperFrames Lite."
