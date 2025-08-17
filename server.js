require('dotenv').config();
const express = require('express');
const path = require('path');
const { askClaude, saveToObsidian, askClaudeAndSave, scanExistingNotes, generateSmartLinks, generateTopicLinks, suggestNewTopicNotes, organizeLinksByRelevance, updateSettings } = require('./claude-obsidian-saver.js');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());
app.use(express.static('.'));

// Serve the main page
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// API endpoint for generating research preview
app.post('/api/preview-research', async (req, res) => {
    try {
        const { question, title } = req.body;

        if (!question || !title) {
            return res.status(400).json({
                success: false,
                error: 'Question and title are required'
            });
        }

        console.log(`🔍 SOMA previewing: "${title}"`);

        // Generate research content
        const response = await askClaude(question);
        
        // Generate smart links (to existing notes) and topic links (also to existing notes only)
        const smartLinks = await generateSmartLinks(response, title);
        const topicLinks = await generateTopicLinks(response, title);
        const newTopicSuggestions = await suggestNewTopicNotes(response, title);
        
        // Organize existing links by relevance (broad to specific)
        const existingLinks = [...smartLinks, ...topicLinks];
        const organizedLinks = existingLinks.length > 0 
            ? await organizeLinksByRelevance(existingLinks, response, title)
            : [];
        
        const existingNotes = scanExistingNotes();

        res.json({
            success: true,
            content: response,
            smartLinks,
            topicLinks,
            organizedLinks,
            newTopicSuggestions,
            existingNotesCount: existingNotes.length,
            preview: response.substring(0, 500) + '...'
        });

    } catch (error) {
        console.error('❌ Preview error:', error);
        res.status(500).json({
            success: false,
            error: 'Preview generation failed'
        });
    }
});

// API endpoint for finalizing and saving notes
app.post('/api/finalize-note', async (req, res) => {
    try {
        const { content, title, selectedLinks } = req.body;

        if (!content || !title) {
            return res.status(400).json({
                success: false,
                error: 'Content and title are required'
            });
        }

        console.log(`💾 SOMA finalizing: "${title}" with ${selectedLinks?.length || 0} selected links`);

        // Create custom markdown with selected links
        const cleanFilename = title.replace(/[^a-zA-Z0-9\s-]/g, '').trim();
        const fullFilename = `${cleanFilename}.md`;
        
        const markdownContent = `---
title: "${cleanFilename}"
created: ${new Date().toISOString()}
tags: ["research", "ai-enhanced"]
type: "concept-note"
selected_links: ${selectedLinks?.length || 0}
---

# ${cleanFilename}

${content}

## Related Topics

${selectedLinks && selectedLinks.length > 0 ? selectedLinks.join(' • ') : 'No links selected'}

## Metadata

- **Created**: ${new Date().toLocaleString()}
- **Source**: AI Research Assistant
- **Type**: Concept Analysis
- **Status**: Research Complete
- **Selected Links**: ${selectedLinks?.length || 0}

---
*Generated with AI assistance for comprehensive idea exploration*
`;

        const fs = require('fs');
        const path = require('path');
        const filePath = path.join(serverSettings.obsidianPath, fullFilename);
        
        fs.writeFileSync(filePath, markdownContent, 'utf8');
        
        res.json({
            success: true,
            filePath: filePath,
            selectedLinksCount: selectedLinks?.length || 0
        });

    } catch (error) {
        console.error('❌ Finalize error:', error);
        res.status(500).json({
            success: false,
            error: 'Note finalization failed'
        });
    }
});

// Legacy endpoint for direct save (keeping for compatibility)
app.post('/api/ask-claude', async (req, res) => {
    try {
        const { question, title } = req.body;

        if (!question || !title) {
            return res.status(400).json({
                success: false,
                error: 'Question and title are required'
            });
        }

        console.log(`🧠 SOMA researching: "${title}"`);
        console.log(`💭 Idea: ${question.substring(0, 100)}...`);

        const result = await askClaudeAndSave(question, title);

        if (result.success) {
            console.log(`✅ Saved to: ${result.filePath}`);
            res.json({
                success: true,
                filePath: result.filePath,
                response: result.response.substring(0, 200) + '...'
            });
        } else {
            console.log(`❌ Error: ${result.error}`);
            res.status(500).json({
                success: false,
                error: result.error
            });
        }

    } catch (error) {
        console.error('❌ Server error:', error);
        res.status(500).json({
            success: false,
            error: 'Internal server error'
        });
    }
});

// Settings management
let serverSettings = {
    apiKey: process.env.ANTHROPIC_API_KEY || '',
    obsidianPath: process.env.OBSIDIAN_VAULT_PATH || '',
    colorTheme: 'soma-blue',
    consciousnessLevel: 'moderate'
};

app.post('/api/update-settings', (req, res) => {
    try {
        const { apiKey, obsidianPath, colorTheme, consciousnessLevel } = req.body;
        
        if (apiKey) serverSettings.apiKey = apiKey;
        if (obsidianPath) serverSettings.obsidianPath = obsidianPath;
        if (colorTheme) serverSettings.colorTheme = colorTheme;
        if (consciousnessLevel) serverSettings.consciousnessLevel = consciousnessLevel;
        
        // Update the claude-obsidian-saver module with new settings
        updateSettings(serverSettings.apiKey, serverSettings.obsidianPath);
        
        console.log(`🔧 SOMA settings updated: theme=${colorTheme}, consciousness=${consciousnessLevel}`);
        console.log(`🔑 API key: ${apiKey ? 'updated' : 'unchanged'}`);
        console.log(`📁 Obsidian path: ${obsidianPath || serverSettings.obsidianPath}`);
        
        res.json({ success: true, settings: serverSettings });
    } catch (error) {
        console.error('❌ Settings update failed:', error);
        res.status(500).json({ success: false, error: 'Settings update failed' });
    }
});

app.get('/api/settings', (req, res) => {
    res.json({ success: true, settings: serverSettings });
});

// Health check
app.get('/api/health', (req, res) => {
    res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// Start server
app.listen(PORT, () => {
    console.log('🧠 SOMA - Idea Research Assistant');
    console.log('==================================');
    console.log(`🌐 Interface: http://localhost:${PORT}`);
    console.log(`🔌 API: http://localhost:${PORT}/api/ask-claude`);
    console.log(`📁 Vault: ${serverSettings.obsidianPath || 'Not configured'}`);
    console.log('==================================');
    console.log('💭 Ready to research your ideas!');
});

module.exports = app;