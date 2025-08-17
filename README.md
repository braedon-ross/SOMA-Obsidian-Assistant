# SOMA - AI Research Assistant

An AI-powered idea research assistant with a SOMA video game inspired terminal interface. Capture your ideas, get comprehensive AI analysis, and save formatted results to your Obsidian vault with smart linking.

## Features

- **Terminal Aesthetic**: SOMA video game inspired interface with atmospheric effects
- **AI Research**: Comprehensive idea analysis using Claude AI
- **Smart Linking**: Automatically connects to existing notes in your Obsidian vault
- **Two-Step Workflow**: Preview research before saving with customizable link selection
- **Existential AI**: Consciousness-aware interface that feels alive
- **Customizable Themes**: Multiple terminal color schemes
- **Settings Panel**: Configure API key, vault path, and interface preferences

## Setup

1. **Clone and Install**:
   ```bash
   git clone <repository-url>
   cd SOMA-Obsidian-Research-Tool
   npm install
   ```

2. **Environment Configuration**:
   ```bash
   cp .env.example .env
   ```
   Edit `.env` and add your:
   - `ANTHROPIC_API_KEY`: Your Claude API key from Anthropic
   - `OBSIDIAN_VAULT_PATH`: Absolute path to your Obsidian vault
   - `PORT`: Server port (default: 3000)

3. **Start the Application**:
   ```bash
   npm start
   # or
   ./launch.sh
   ```

4. **Open Interface**: Navigate to `http://localhost:3000`

## Usage

1. **Research Ideas**: Enter your concept in the terminal interface
2. **Preview Results**: Review the AI analysis and suggested connections
3. **Select Links**: Choose which existing notes to link to
4. **Save to Obsidian**: Finalize and save formatted markdown to your vault

## Settings

Access settings via the gear icon (⚙) in the terminal titlebar:

- **Console Color Theme**: Choose from 5 terminal color schemes
- **Anthropic API Key**: Update your Claude API key
- **Obsidian Vault Path**: Change where notes are saved
- **Consciousness Level**: Adjust AI personality frequency

## File Structure

- `server.js`: Express server with API endpoints
- `claude-obsidian-saver.js`: Core AI and file handling logic
- `index.html`: Frontend interface with SOMA aesthetic
- `launch.sh`: Quick start script
- `.env`: Environment variables (not committed)

## Security

- API keys and personal paths are stored in `.env` (gitignored)
- Settings can be configured through the interface
- No sensitive data is committed to the repository

## License

MIT