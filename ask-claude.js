#!/usr/bin/env node

const { askClaudeAndSave } = require('./claude-obsidian-saver.js');
const readline = require('readline');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

function ask(question) {
  return new Promise((resolve) => {
    rl.question(question, resolve);
  });
}

async function main() {
  console.log('🤖 Claude → Obsidian Assistant');
  console.log('================================\n');

  try {
    const question = await ask('What would you like to ask Claude? ');
    const title = await ask('What should I title this note? ');
    
    console.log('\n🤖 Asking Claude and saving to Obsidian...\n');
    
    const result = await askClaudeAndSave(question, title);
    
    if (result.success) {
      console.log('✅ Success!');
      console.log(`📄 Note saved: ${result.filePath}`);
      console.log(`📝 Preview: ${result.response.substring(0, 150)}...`);
    } else {
      console.log('❌ Error:', result.error);
    }
    
  } catch (error) {
    console.error('❌ Unexpected error:', error.message);
  } finally {
    rl.close();
  }
}

// Handle command line arguments
if (process.argv.length > 2) {
  const question = process.argv.slice(2).join(' ');
  const title = `Claude Response ${new Date().toISOString().slice(0, 10)}`;
  
  askClaudeAndSave(question, title).then(result => {
    if (result.success) {
      console.log('✅ Success! Saved to:', result.filePath);
    } else {
      console.log('❌ Error:', result.error);
    }
  });
} else {
  main();
}