const fs = require('fs');
const path = require('path');

// Default Claude API configuration (can be overridden by settings)
let CLAUDE_API_KEY = process.env.ANTHROPIC_API_KEY || '';
let OBSIDIAN_DIR = process.env.OBSIDIAN_VAULT_PATH || '';

// Settings update function
function updateSettings(newApiKey, newObsidianPath) {
    if (newApiKey) CLAUDE_API_KEY = newApiKey;
    if (newObsidianPath) OBSIDIAN_DIR = newObsidianPath;
}

/**
 * Send a message to Claude and get a response
 * @param {string} message - The message to send to Claude
 * @param {string} systemPrompt - Optional system prompt to guide Claude's behavior
 * @returns {Promise<string>} Claude's response
 */
async function askClaude(message, systemPrompt = "You are an AI research assistant that helps expand and analyze ideas. When users share concepts, research them thoroughly and provide comprehensive analysis, explore related concepts, and suggest implementation approaches. Structure your responses with clear markdown headings, use bullet points, and include both practical and theoretical insights. Be thorough but maintain clarity. Provide definitive insights and conclusions rather than asking questions. Focus on delivering actionable information and comprehensive analysis.") {
  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': CLAUDE_API_KEY,
        'Content-Type': 'application/json',
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-3-5-sonnet-20241022',
        max_tokens: 4000,
        system: systemPrompt,
        messages: [{
          role: 'user',
          content: message
        }]
      })
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(`Claude API error: ${response.status} - ${JSON.stringify(errorData)}`);
    }

    const data = await response.json();
    return data.content[0].text;
    
  } catch (error) {
    console.error('Error calling Claude API:', error);
    throw error;
  }
}

/**
 * Scan existing Obsidian vault for note titles and content
 * @returns {Array<object>} Array of existing notes with titles and keywords
 */
function scanExistingNotes() {
  try {
    if (!fs.existsSync(OBSIDIAN_DIR)) {
      return [];
    }

    const notes = [];
    const files = fs.readdirSync(OBSIDIAN_DIR).filter(file => file.endsWith('.md'));
    
    files.forEach(file => {
      try {
        const filePath = path.join(OBSIDIAN_DIR, file);
        const content = fs.readFileSync(filePath, 'utf8');
        
        // Extract title from frontmatter or filename
        const titleMatch = content.match(/^title:\s*"?([^"]+)"?$/m);
        const title = titleMatch ? titleMatch[1] : path.basename(file, '.md');
        
        // Extract key phrases and topics from content
        const keywords = extractKeywords(content);
        
        notes.push({
          title,
          filename: file,
          keywords: keywords.slice(0, 10) // Keep top 10 keywords
        });
      } catch (error) {
        console.warn(`Could not read note ${file}:`, error.message);
      }
    });
    
    return notes;
  } catch (error) {
    console.warn('Could not scan existing notes:', error.message);
    return [];
  }
}

/**
 * Extract keywords and important phrases from content
 * @param {string} content - Content to analyze
 * @returns {Array<string>} Array of keywords
 */
function extractKeywords(content) {
  // Remove frontmatter, code blocks, and markdown syntax
  const cleanContent = content
    .replace(/^---[\s\S]*?---/m, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`]+`/g, '')
    .replace(/[#*_\[\]()]/g, '')
    .toLowerCase();
  
  // Split into words and filter
  const words = cleanContent
    .split(/\s+/)
    .filter(word => 
      word.length > 3 && 
      !['this', 'that', 'with', 'have', 'will', 'been', 'from', 'they', 'were', 'said', 'each', 'which', 'their', 'time', 'more', 'very', 'what', 'know', 'just', 'first', 'into', 'over', 'think', 'also', 'your', 'work', 'life', 'only', 'new', 'years', 'way', 'may', 'say'].includes(word)
    );
  
  // Count frequency and return most common
  const frequency = {};
  words.forEach(word => frequency[word] = (frequency[word] || 0) + 1);
  
  return Object.entries(frequency)
    .sort(([,a], [,b]) => b - a)
    .map(([word]) => word);
}

/**
 * Use AI to analyze relevance of potential links
 * @param {string} newContent - The new note content
 * @param {string} newTitle - The new note title
 * @param {Array<object>} candidateNotes - Potential notes to link to
 * @returns {Promise<Array<string>>} Array of relevant note titles
 */
async function analyzeSmartLinkRelevance(newContent, newTitle, candidateNotes) {
  if (candidateNotes.length === 0) return [];
  
  const analysisPrompt = `You are analyzing whether existing notes should be linked to a new research note.

NEW NOTE:
Title: "${newTitle}"
Content: "${newContent.substring(0, 2000)}..."

EXISTING NOTES TO EVALUATE:
${candidateNotes.map((note, i) => `${i + 1}. "${note.title}" - Keywords: ${note.keywords.slice(0, 5).join(', ')}`).join('\n')}

Instructions:
- Determine which existing notes are GENUINELY relevant to the new note's topic
- Only suggest links that would be truly valuable for knowledge connections
- Consider thematic relevance, not just keyword overlap
- Be selective - it's better to have fewer, high-quality links
- Respond with ONLY the numbers of relevant notes (e.g., "1, 3, 7") or "none" if no notes are relevant

Response:`;

  try {
    const response = await askClaude(analysisPrompt, "You are a knowledge management expert who creates precise, meaningful connections between research topics. Only suggest links that provide genuine value.");
    
    const relevantIndices = response.toLowerCase().includes('none') 
      ? [] 
      : response.match(/\d+/g)?.map(n => parseInt(n) - 1) || [];
    
    return relevantIndices
      .filter(i => i >= 0 && i < candidateNotes.length)
      .map(i => candidateNotes[i].title);
  } catch (error) {
    console.warn('AI analysis failed, falling back to basic matching:', error.message);
    return [];
  }
}

/**
 * Generate smart links to existing notes using AI analysis
 * @param {string} content - The content to analyze
 * @param {string} title - The title of the note
 * @returns {Promise<Array<string>>} Array of smart links to existing notes
 */
async function generateSmartLinks(content, title) {
  const existingNotes = scanExistingNotes();
  const smartLinks = new Set();
  
  // First, check for explicit title mentions in content
  existingNotes.forEach(note => {
    if (note.title.toLowerCase() === title.toLowerCase()) return;
    
    if (content.toLowerCase().includes(note.title.toLowerCase())) {
      smartLinks.add(`[[${note.title}]]`);
    }
  });
  
  // Get candidate notes for AI analysis (exclude already found explicit mentions)
  const candidateNotes = existingNotes.filter(note => 
    note.title.toLowerCase() !== title.toLowerCase() && 
    !smartLinks.has(`[[${note.title}]]`)
  );
  
  // Use AI to analyze relevance for remaining candidates
  if (candidateNotes.length > 0) {
    try {
      const relevantTitles = await analyzeSmartLinkRelevance(content, title, candidateNotes);
      relevantTitles.forEach(noteTitle => {
        smartLinks.add(`[[${noteTitle}]]`);
      });
    } catch (error) {
      console.warn('Smart link AI analysis failed:', error.message);
    }
  }
  
  return Array.from(smartLinks);
}

/**
 * Generate suggestions for new topic notes to create (not links to existing ones)
 * @param {string} content - The content to analyze
 * @param {string} title - The title of the note
 * @returns {Promise<Array<string>>} Array of suggested new topic notes
 */
async function suggestNewTopicNotes(content, title) {
  const existingNotes = scanExistingNotes();
  const existingTitles = existingNotes.map(note => note.title.toLowerCase());
  
  const analysisPrompt = `Analyze this research content and suggest 2-4 new topic notes that would be valuable to create in this knowledge vault.

RESEARCH CONTENT:
Title: "${title}"
Content: "${content.substring(0, 2000)}..."

EXISTING NOTES IN VAULT:
${existingNotes.slice(0, 20).map(note => `- ${note.title}`).join('\n')}

Instructions:
- Suggest NEW topic notes that would complement this research
- These are notes that DON'T exist yet but would be valuable to create
- Focus on broader categories or related concepts that could house multiple related notes
- Avoid suggesting notes that already exist in the vault
- Use descriptive titles that would work well as Obsidian note names
- Maximum 4 suggestions, minimum 2

Respond with ONLY the note titles, one per line (no [[ ]] brackets).

Example for a chess opening note:
Chess Opening Theory
Tactical Patterns
Chess Strategy Fundamentals

Response:`;

  try {
    const response = await askClaude(analysisPrompt, "You are a knowledge architect who suggests valuable topic notes to expand a knowledge vault systematically.");
    
    const suggestions = response.split('\n')
      .map(line => line.trim())
      .filter(line => line && !existingTitles.includes(line.toLowerCase()))
      .slice(0, 4);
    
    return suggestions.map(title => `[[${title}]]`);
  } catch (error) {
    console.warn('New topic suggestions failed:', error.message);
    return [];
  }
}

/**
 * Generate topic links ONLY to existing notes in the vault
 * @param {string} content - The content to analyze
 * @param {string} title - The title of the note
 * @returns {Promise<Array<string>>} Array of links to existing topic notes
 */
async function generateTopicLinks(content, title) {
  const existingNotes = scanExistingNotes();
  
  if (existingNotes.length === 0) {
    return []; // No existing notes to link to
  }
  
  const analysisPrompt = `Analyze this research content and identify which EXISTING notes in the vault should be linked to.

RESEARCH CONTENT:
Title: "${title}"
Content: "${content.substring(0, 2000)}..."

EXISTING NOTES IN VAULT:
${existingNotes.map((note, i) => `${i + 1}. "${note.title}" - Keywords: ${note.keywords.slice(0, 3).join(', ')}`).join('\n')}

Instructions:
- ONLY suggest links to notes that already exist in the vault (listed above)
- Choose notes that are genuinely relevant to the research topic
- Consider thematic connections, not just keyword overlap
- Be selective - only suggest truly valuable connections
- Respond with ONLY the numbers of relevant existing notes (e.g., "2, 5, 8") or "none"

Response:`;

  try {
    const response = await askClaude(analysisPrompt, "You are a knowledge connection expert who only creates links between genuinely related existing content.");
    
    if (response.toLowerCase().includes('none')) {
      return [];
    }
    
    const relevantIndices = response.match(/\d+/g)?.map(n => parseInt(n) - 1) || [];
    
    return relevantIndices
      .filter(i => i >= 0 && i < existingNotes.length)
      .map(i => `[[${existingNotes[i].title}]]`);
      
  } catch (error) {
    console.warn('Existing note analysis failed:', error.message);
    return [];
  }
}

/**
 * Organize links from broad to specific using AI analysis
 * @param {Array<string>} links - Array of links to organize
 * @param {string} content - The research content for context
 * @param {string} title - The research title
 * @returns {Promise<Array<object>>} Array of organized links with metadata
 */
async function organizeLinksByRelevance(links, content, title) {
  if (links.length === 0) return [];
  
  const organizationPrompt = `Organize these topic links from BROAD to SPECIFIC based on their relationship to the research content.

RESEARCH:
Title: "${title}"
Content: "${content.substring(0, 1500)}..."

LINKS TO ORGANIZE:
${links.map((link, i) => `${i + 1}. ${link}`).join('\n')}

Instructions:
- Order from broadest/most general topic to most specific/narrow topic
- Consider how directly each topic relates to the main research subject
- Format your response as: number|relevance_level|description
- Use relevance levels: broad, intermediate, specific
- Be concise with descriptions (5-8 words max)

Example response:
3|broad|General category encompassing the topic
1|intermediate|Related field or discipline
2|specific|Direct subject matter

Response:`;

  try {
    const response = await askClaude(organizationPrompt, "You are a knowledge taxonomy expert who organizes topics by hierarchical specificity and relevance.");
    
    const organized = [];
    const lines = response.split('\n').filter(line => line.includes('|'));
    
    lines.forEach(line => {
      const parts = line.split('|');
      if (parts.length >= 3) {
        const index = parseInt(parts[0]) - 1;
        const relevance = parts[1].trim();
        const description = parts[2].trim();
        
        if (index >= 0 && index < links.length) {
          organized.push({
            link: links[index],
            relevance,
            description,
            selected: true // Default to selected
          });
        }
      }
    });
    
    return organized;
  } catch (error) {
    console.warn('Link organization failed, using default order:', error.message);
    // Fallback: return links in original order with default metadata
    return links.map(link => ({
      link,
      relevance: 'intermediate',
      description: 'Related topic',
      selected: true
    }));
  }
}

/**
 * Legacy topic mapping (keeping for reference, but now unused)
 */
function generateTopicLinksLegacy(content, title) {
  const topicMap = {
    // Technology & Software
    'ai': ['Artificial Intelligence', 'Machine Learning', 'Technology', 'Deep Learning', 'Neural Networks'],
    'artificial intelligence': ['Artificial Intelligence', 'Machine Learning', 'Technology', 'AI Ethics', 'Automation'],
    'machine learning': ['Machine Learning', 'Artificial Intelligence', 'Data Science', 'Statistics', 'Algorithms'],
    'software': ['Software Development', 'Technology', 'Programming', 'Engineering', 'Computer Science'],
    'programming': ['Programming', 'Software Development', 'Technology', 'Computer Science', 'Algorithms'],
    'code': ['Programming', 'Software Development', 'Technology', 'Computer Science'],
    'algorithm': ['Algorithms', 'Computer Science', 'Programming', 'Mathematics', 'Data Structures'],
    'data': ['Data Science', 'Analytics', 'Technology', 'Statistics', 'Big Data'],
    'web': ['Web Development', 'Programming', 'Internet', 'Technology'],
    'app': ['Mobile Apps', 'Software Development', 'Technology', 'User Experience'],
    'database': ['Databases', 'Data Management', 'Technology', 'Information Systems'],
    'cybersecurity': ['Cybersecurity', 'Information Security', 'Technology', 'Privacy'],
    'blockchain': ['Blockchain', 'Cryptocurrency', 'Technology', 'Decentralization'],
    'cloud': ['Cloud Computing', 'Technology', 'Infrastructure', 'Software as a Service'],
    
    // Games & Entertainment
    'game': ['Video Games', 'Gaming', 'Entertainment', 'Interactive Media', 'Game Design'],
    'video game': ['Video Games', 'Gaming', 'Entertainment', 'Interactive Media'],
    'gaming': ['Video Games', 'Gaming', 'Entertainment', 'Esports'],
    'soma': ['Video Games', 'Horror Games', 'Frictional Games', 'Sci-Fi Horror', 'Existential Horror'],
    'horror': ['Horror', 'Entertainment', 'Psychological Horror', 'Fear'],
    'movie': ['Movies', 'Cinema', 'Entertainment', 'Film Theory'],
    'music': ['Music', 'Audio', 'Entertainment', 'Sound Design', 'Composition'],
    'streaming': ['Streaming', 'Entertainment', 'Digital Media', 'Technology'],
    
    // Business & Economics
    'business': ['Business', 'Entrepreneurship', 'Economics', 'Management', 'Strategy'],
    'startup': ['Startups', 'Business', 'Entrepreneurship', 'Innovation', 'Venture Capital'],
    'market': ['Markets', 'Economics', 'Business', 'Finance', 'Trading'],
    'strategy': ['Strategy', 'Business', 'Planning', 'Management', 'Decision Making'],
    'finance': ['Finance', 'Economics', 'Business', 'Investment', 'Money'],
    'investment': ['Investment', 'Finance', 'Economics', 'Wealth Building', 'Portfolio Management'],
    'marketing': ['Marketing', 'Business', 'Advertising', 'Brand Management', 'Digital Marketing'],
    'sales': ['Sales', 'Business', 'Revenue', 'Customer Relations', 'Marketing'],
    'management': ['Management', 'Business', 'Leadership', 'Operations', 'Strategy'],
    'economics': ['Economics', 'Finance', 'Business', 'Markets', 'Policy'],
    
    // Science & Research
    'research': ['Research', 'Science', 'Academia', 'Scientific Method', 'Knowledge'],
    'science': ['Science', 'Research', 'Discovery', 'Scientific Method', 'Knowledge'],
    'experiment': ['Experiments', 'Science', 'Research', 'Scientific Method', 'Data Collection'],
    'study': ['Studies', 'Research', 'Academia', 'Education', 'Learning'],
    'physics': ['Physics', 'Science', 'Mathematics', 'Natural Laws', 'Universe'],
    'chemistry': ['Chemistry', 'Science', 'Molecules', 'Chemical Reactions', 'Materials'],
    'biology': ['Biology', 'Science', 'Life Sciences', 'Evolution', 'Genetics'],
    'mathematics': ['Mathematics', 'Logic', 'Numbers', 'Patterns', 'Problem Solving'],
    'space': ['Space', 'Astronomy', 'Universe', 'Exploration', 'Cosmos'],
    'quantum': ['Quantum Physics', 'Physics', 'Science', 'Quantum Mechanics', 'Reality'],
    
    // Philosophy & Psychology
    'consciousness': ['Consciousness', 'Philosophy', 'Psychology', 'Mind', 'Awareness'],
    'philosophy': ['Philosophy', 'Ethics', 'Thinking', 'Logic', 'Metaphysics'],
    'ethics': ['Ethics', 'Philosophy', 'Morality', 'Values', 'Right and Wrong'],
    'psychology': ['Psychology', 'Mental Health', 'Behavior', 'Mind', 'Human Nature'],
    'mind': ['Mind', 'Psychology', 'Consciousness', 'Cognition', 'Mental Processes'],
    'logic': ['Logic', 'Philosophy', 'Reasoning', 'Critical Thinking', 'Arguments'],
    'metaphysics': ['Metaphysics', 'Philosophy', 'Reality', 'Existence', 'Being'],
    'epistemology': ['Epistemology', 'Philosophy', 'Knowledge', 'Truth', 'Belief'],
    'existentialism': ['Existentialism', 'Philosophy', 'Meaning', 'Freedom', 'Authenticity'],
    
    // Health & Wellness
    'health': ['Health', 'Wellness', 'Medicine', 'Fitness', 'Nutrition'],
    'mental health': ['Mental Health', 'Psychology', 'Wellness', 'Therapy', 'Emotional Health'],
    'medicine': ['Medicine', 'Health', 'Healthcare', 'Medical Science', 'Treatment'],
    'fitness': ['Fitness', 'Health', 'Exercise', 'Physical Training', 'Wellness'],
    'nutrition': ['Nutrition', 'Health', 'Diet', 'Food Science', 'Wellness'],
    'therapy': ['Therapy', 'Mental Health', 'Treatment', 'Healing', 'Psychology'],
    'wellness': ['Wellness', 'Health', 'Self-Care', 'Balance', 'Mindfulness'],
    'meditation': ['Meditation', 'Mindfulness', 'Wellness', 'Mental Health', 'Spirituality'],
    
    // Creative & Arts
    'art': ['Art', 'Creativity', 'Design', 'Visual Arts', 'Expression'],
    'design': ['Design', 'Art', 'Creativity', 'Visual Design', 'User Experience'],
    'creativity': ['Creativity', 'Art', 'Innovation', 'Imagination', 'Creative Process'],
    'writing': ['Writing', 'Literature', 'Communication', 'Storytelling', 'Content Creation'],
    'photography': ['Photography', 'Visual Arts', 'Art', 'Image Creation', 'Visual Storytelling'],
    'animation': ['Animation', 'Visual Arts', 'Digital Art', 'Motion Graphics', 'Storytelling'],
    'film': ['Film', 'Cinema', 'Visual Storytelling', 'Entertainment', 'Art'],
    
    // Environment & Nature
    'environment': ['Environment', 'Climate', 'Sustainability', 'Ecology', 'Conservation'],
    'climate': ['Climate Change', 'Environment', 'Sustainability', 'Global Warming', 'Weather'],
    'nature': ['Nature', 'Environment', 'Biology', 'Ecology', 'Wildlife'],
    'sustainability': ['Sustainability', 'Environment', 'Green Technology', 'Conservation', 'Climate'],
    'ecology': ['Ecology', 'Environment', 'Biology', 'Ecosystems', 'Nature'],
    'renewable': ['Renewable Energy', 'Sustainability', 'Environment', 'Clean Energy', 'Technology'],
    'conservation': ['Conservation', 'Environment', 'Sustainability', 'Wildlife Protection', 'Ecology'],
    
    // Social & Politics
    'society': ['Society', 'Social Issues', 'Culture', 'Community', 'Civilization'],
    'politics': ['Politics', 'Government', 'Policy', 'Democracy', 'Power'],
    'culture': ['Culture', 'Society', 'Anthropology', 'Traditions', 'Social Norms'],
    'community': ['Community', 'Society', 'Social Networks', 'Relationships', 'Collaboration'],
    'education': ['Education', 'Learning', 'Knowledge', 'Teaching', 'Academia'],
    'democracy': ['Democracy', 'Politics', 'Government', 'Voting', 'Civil Rights'],
    'human rights': ['Human Rights', 'Ethics', 'Society', 'Justice', 'Equality'],
    'justice': ['Justice', 'Ethics', 'Law', 'Fairness', 'Human Rights'],
    
    // Personal Development
    'productivity': ['Productivity', 'Time Management', 'Efficiency', 'Goal Setting', 'Personal Development'],
    'learning': ['Learning', 'Education', 'Knowledge', 'Skill Development', 'Growth'],
    'habits': ['Habits', 'Behavior Change', 'Personal Development', 'Psychology', 'Self-Improvement'],
    'goals': ['Goal Setting', 'Achievement', 'Personal Development', 'Planning', 'Success'],
    'motivation': ['Motivation', 'Psychology', 'Personal Development', 'Achievement', 'Drive'],
    
    // Communication & Language
    'communication': ['Communication', 'Language', 'Social Skills', 'Writing', 'Public Speaking'],
    'language': ['Language', 'Communication', 'Linguistics', 'Writing', 'Translation'],
    'storytelling': ['Storytelling', 'Communication', 'Writing', 'Narrative', 'Art'],
    
    // Innovation & Future
    'innovation': ['Innovation', 'Technology', 'Creativity', 'Problem Solving', 'Future'],
    'future': ['Future', 'Technology', 'Innovation', 'Trends', 'Prediction'],
    'automation': ['Automation', 'Technology', 'Artificial Intelligence', 'Future', 'Efficiency'],
    'robotics': ['Robotics', 'Technology', 'Automation', 'Engineering', 'Artificial Intelligence']
  };

  const links = new Set();
  const lowercaseContent = (content + ' ' + title).toLowerCase();
  
  // Find matching topics
  Object.entries(topicMap).forEach(([keyword, topics]) => {
    if (lowercaseContent.includes(keyword)) {
      topics.forEach(topic => links.add(`[[${topic}]]`));
    }
  });

  return Array.from(links);
}

/**
 * Save text content to a markdown file in your Obsidian directory
 * @param {string} content - The content to save
 * @param {string} filename - The filename (without extension)
 * @returns {Promise<string>} The full path of the saved file
 */
async function saveToObsidian(content, filename) {
  try {
    // Ensure the Obsidian directory exists
    if (!fs.existsSync(OBSIDIAN_DIR)) {
      fs.mkdirSync(OBSIDIAN_DIR, { recursive: true });
    }

    // Clean the filename (remove invalid characters)
    const cleanFilename = filename.replace(/[^a-zA-Z0-9\s\-_]/g, '').trim();
    const fullFilename = `${cleanFilename}.md`;
    const filePath = path.join(OBSIDIAN_DIR, fullFilename);

    // Generate smart links only (to existing notes)
    const smartLinks = await generateSmartLinks(content, cleanFilename);
    const topicLinks = await generateTopicLinks(content, cleanFilename);
    const allLinks = [...new Set([...smartLinks, ...topicLinks])];
    
    // Create markdown content with enhanced formatting
    const markdownContent = `---
title: "${cleanFilename}"
created: ${new Date().toISOString()}
tags: ["research", "ai-enhanced"]
type: "concept-note"
smart_links: ${smartLinks.length}
topic_links: ${topicLinks.length}
---

# ${cleanFilename}

${content}

## Related Topics

${allLinks.length > 0 ? allLinks.join(' • ') : 'No automatic links detected'}

${smartLinks.length > 0 ? `

## Smart Links to Existing Notes

${smartLinks.join(' • ')}` : ''}

## Metadata

- **Created**: ${new Date().toLocaleString()}
- **Source**: AI Research Assistant
- **Type**: Concept Analysis
- **Status**: Research Complete
- **Smart Links Found**: ${smartLinks.length}
- **Topic Links**: ${topicLinks.length}

---
*Generated with AI assistance for comprehensive idea exploration*
`;

    // Write the file
    fs.writeFileSync(filePath, markdownContent, 'utf8');
    console.log(`✅ Saved to: ${filePath}`);
    return filePath;
    
  } catch (error) {
    console.error('Error saving to Obsidian:', error);
    throw error;
  }
}

/**
 * Complete workflow: Ask Claude a question and save the response to Obsidian
 * @param {string} question - Your question for Claude
 * @param {string} title - Title for the saved note
 * @param {string} systemPrompt - Optional system prompt
 * @returns {Promise<object>} Object with response and file path
 */
async function askClaudeAndSave(question, title, systemPrompt) {
  try {
    console.log('🤖 Asking Claude...');
    const response = await askClaude(question, systemPrompt);
    
    console.log('💾 Saving to Obsidian...');
    const filePath = await saveToObsidian(response, title);
    
    return {
      response,
      filePath,
      success: true
    };
    
  } catch (error) {
    console.error('❌ Error in workflow:', error);
    return {
      error: error.message,
      success: false
    };
  }
}

// Export functions for use in other files
module.exports = {
  askClaude,
  saveToObsidian,
  askClaudeAndSave,
  scanExistingNotes,
  generateSmartLinks,
  generateTopicLinks,
  suggestNewTopicNotes,
  organizeLinksByRelevance,
  updateSettings
};

// Example usage if run directly
if (require.main === module) {
  // Example: Ask Claude about a topic and save the response
  askClaudeAndSave(
    "Explain the key principles of sustainable urban farming and how to implement them in a small city.",
    "Sustainable Urban Farming Guide",
    "You are an expert in sustainable agriculture and urban planning. Provide detailed, actionable advice."
  ).then(result => {
    if (result.success) {
      console.log('🎉 Complete! Claude response saved to:', result.filePath);
    } else {
      console.log('❌ Failed:', result.error);
    }
  });
}