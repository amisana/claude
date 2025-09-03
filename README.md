# Claude Conversation Export Tool

A powerful browser script to export all your Claude conversations, including attachments, images, and PDFs, into a well-organized ZIP archive.

## 🚀 Features

- **Complete Export**: Downloads all conversations from your Claude organization
- **File Attachments**: Supports images, PDFs, and text attachments
- **Smart Organization**: Creates organized folder structure with sanitized filenames
- **Robust Error Handling**: Built-in retry logic with exponential backoff
- **Progress Tracking**: Real-time progress updates with ETA calculations
- **Configurable**: Easy-to-adjust settings for different use cases
- **Rate Limiting**: Respects API limits with configurable batch processing

## 📁 Export Structure

The script creates a ZIP file with the following structure:

```
2024-01-15T1430+5_claude_export.zip
├── 2024-01-15T1430+5_claude_export.json    # Master JSON with all conversations
└── 2024-01-15_My_Conversation_12345678/    # Individual conversation folders
    ├── conversation.json                    # Full conversation data
    ├── document_uuid.pdf                   # PDF attachments
    ├── image_uuid.png                      # Images
    └── textfile_uuid.txt                   # Text attachments
```

## 🛠️ Usage

### Prerequisites
- Must be logged into [Claude.ai](https://claude.ai) in your browser
- Must have conversations in your account to export

### Running the Script

1. **Open Claude in your browser** and make sure you're logged in
2. **Open Developer Tools** (F12 or right-click → Inspect)
3. **Go to the Console tab**
4. **Copy and paste** the entire `script.js` content
5. **Press Enter** to run the script
6. **Wait for completion** - the script will show progress updates
7. **Download will start automatically** when finished

### Configuration Options

Before running, you can modify these settings at the top of the script:

```javascript
const CONFIG = {
  downloadImages: false,       // Set to true to download images
  downloadAttachments: false,  // Set to true to download text attachments  
  downloadPDFs: false,         // Set to true to download PDFs
  batchSize: 50,              // Conversations per batch (reduce if rate limited)
  delayBetweenBatches: 100,   // Milliseconds between batches
  maxFileRetries: 5           // Max retries for failed file downloads
};
```

## ⚙️ Configuration Guide

### File Download Options

- **`downloadImages`**: Downloads images attached to conversations (PNG, JPG, etc.)
- **`downloadAttachments`**: Downloads text-based attachments and extracts their content
- **`downloadPDFs`**: Downloads PDF documents attached to conversations

### Performance Tuning

- **`batchSize`**: Number of conversations to process simultaneously
  - Higher = faster but more likely to hit rate limits
  - Lower = slower but more reliable
  - Recommended: 25-50

- **`delayBetweenBatches`**: Pause between batches in milliseconds
  - Increase if you encounter rate limiting
  - Recommended: 100-500ms

- **`maxFileRetries`**: How many times to retry failed file downloads
  - Recommended: 3-5

## 📊 Progress Monitoring

The script provides detailed progress information:

```
Found 150 conversations to fetch
Download settings: Images: NO, Attachments: NO, PDFs: NO
Progress: 50/150 conversations (33%) - Files: 25 ok, 2 failed - ETA: 2m 30s
Progress: 100/150 conversations (67%) - Files: 48 ok, 3 failed - ETA: 1m 15s
Fetch complete! Successfully got 148 conversations, 2 failed - Files: 71 succeeded, 4 failed
```

## 🔧 Technical Details

### How It Works

1. **Authentication**: Extracts organization ID from browser cookies
2. **Library Loading**: Dynamically loads JSZip library if not present
3. **API Calls**: Uses Claude's internal API to fetch conversation lists and details
4. **File Downloads**: Downloads attachments using retry logic with exponential backoff
5. **Organization**: Creates structured folders with sanitized filenames
6. **Compression**: Packages everything into a downloadable ZIP file

### Error Handling

- **Rate Limiting**: Automatically handles 429 responses with backoff
- **Server Errors**: Retries 5xx errors with exponential backoff
- **Network Issues**: Robust retry logic for network failures
- **File Failures**: Continues export even if some files fail to download

### Security Considerations

- Runs entirely in your browser - no data sent to third parties
- Uses your existing Claude session cookies for authentication
- All processing happens client-side
- Sanitizes filenames to prevent directory traversal

## 🐛 Troubleshooting

### Common Issues

**"Organization ID not found"**
- Make sure you're logged into Claude.ai
- Try refreshing the page and running the script again

**Rate limiting errors**
- Reduce `batchSize` to 25 or lower
- Increase `delayBetweenBatches` to 500ms or higher

**Script stops unexpectedly**
- Check browser console for error messages
- Try running with all file downloads disabled first
- Refresh Claude.ai and try again

**Large exports taking too long**
- Disable file downloads (`downloadImages`, `downloadPDFs`, `downloadAttachments` = false)
- Reduce batch size
- Run during off-peak hours

### Memory Usage

For accounts with many conversations or large files:
- The script loads everything into browser memory before creating the ZIP
- Very large exports (>1GB) may cause browser memory issues
- Consider running the export in smaller batches if needed

## 📝 Output Files

### Master JSON File
Contains all conversation data in a single JSON array with complete metadata, messages, and file references.

### Individual Conversation Folders
Each conversation gets its own folder with:
- `conversation.json`: Complete conversation data
- Actual file attachments with preserved extensions
- Sanitized filenames to ensure compatibility

### Filename Sanitization
- Removes invalid characters: `\ / : * ? " < > |`
- Limits length to prevent filesystem issues
- Adds UUIDs to ensure uniqueness
- Preserves original file extensions

## 🤝 Contributing

This is a utility script for personal use. Feel free to modify it for your needs:

- Adjust the configuration options
- Modify the folder structure logic
- Add support for additional file types
- Improve error handling

## ⚠️ Disclaimer

This script uses Claude's internal API endpoints which may change without notice. Use at your own risk and respect Claude's terms of service. This tool is for personal data export only.

## 📄 License

This script is provided as-is for personal use. Modify and distribute freely.
