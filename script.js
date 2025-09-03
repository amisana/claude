// First, dynamically load JSZip
(async function() {
  // Configuration options
  const CONFIG = {
    downloadImages: false,       // Set to false to skip downloading images
    downloadAttachments: false,  // Set to false to skip extracting (text) attachments
    downloadPDFs: false,         // Set to false to skip downloading PDFs
    batchSize: 50,              // Number of conversations to process at once
    delayBetweenBatches: 100,   // Milliseconds to wait between batches
    maxFileRetries: 5           // Max retries for file downloads
  };
  
  // Get organization ID from cookies
  function getOrganizationId() {
    const cookies = document.cookie.split(';');
    for (const cookie of cookies) {
      const [name, value] = cookie.trim().split('=');
      if (name === 'lastActiveOrg') {
        return decodeURIComponent(value);
      }
    }
    
    console.error("Could not find organization ID from cookies. Please check if you're logged in to Claude.");
    throw new Error("Organization ID not found");
  }
  
  // Get the organization ID
  const organizationId = getOrganizationId();
  console.log(`Using organization ID: ${organizationId}`);
  
  // Check if JSZip is already loaded
  if (typeof JSZip === 'undefined') {
    console.log("Loading JSZip library...");
    // Create script element and load JSZip
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
    document.head.appendChild(script);
    
    // Wait for script to load
    await new Promise(resolve => {
      script.onload = resolve;
      script.onerror = () => {
        console.error("Failed to load JSZip");
        resolve();
      };
    });
    
    // Check if JSZip loaded successfully
    if (typeof JSZip === 'undefined') {
      console.error("JSZip failed to load, cannot continue");
      return;
    }
    
    console.log("JSZip loaded successfully");
  }
  
  async function fetchWithRetry(url, maxRetries = 3, backoffMs = 1000) {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const response = await fetch(url);
        if (!response.ok) {
          const status = response.status;
          // Handle server errors (500-599) and rate limiting
          if (status >= 500 && status < 600 || status === 429) {
            console.log(`Server error or rate limited (${status}), attempt ${attempt}/${maxRetries}, waiting ${backoffMs}ms...`);
            await new Promise(resolve => setTimeout(resolve, backoffMs));
            backoffMs *= 2;
            continue;
          }
          throw new Error(`HTTP ${status}`);
        }
        return await response.json();
      } catch (error) {
        if (attempt === maxRetries) throw error;
        console.log(`Attempt ${attempt} failed, retrying...`);
        await new Promise(resolve => setTimeout(resolve, backoffMs));
        backoffMs *= 1.5;
      }
    }
  }

  async function downloadFileWithRetry(url, maxRetries = CONFIG.maxFileRetries, backoffMs = 1500) {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const response = await fetch(`https://claude.ai${url}`);
        
        if (!response.ok) {
          const status = response.status;
          
          // Handle any server error (500-599) or rate limiting
          if (status >= 500 && status < 600 || status === 429) {
            console.log(`File download error ${status}, attempt ${attempt}/${maxRetries}, waiting ${backoffMs}ms...`);
            await new Promise(resolve => setTimeout(resolve, backoffMs));
            backoffMs *= 1.5; // Increase backoff time
            continue;
          }
          
          throw new Error(`HTTP ${status}`);
        }
        
        const blob = await response.blob();
        return blob;
      } catch (error) {
        console.error(`Download attempt ${attempt} failed: ${error.message}`);
        
        if (attempt === maxRetries) {
          console.error(`All ${maxRetries} attempts failed for ${url}`);
          return null;
        }
        
        await new Promise(resolve => setTimeout(resolve, backoffMs));
        backoffMs *= 1.5; // Increase backoff time
      }
    }
    return null;
  }

  // Function to sanitize filenames
  function sanitizeFileName(name) {
    return name.replace(/[\\/:*?"<>|]/g, '_').trim();
  }

  async function downloadAllConversations(batchSize = CONFIG.batchSize, delayMs = CONFIG.delayBetweenBatches) {
    try {
      const listResponse = await fetchWithRetry(`https://claude.ai/api/organizations/${organizationId}/chat_conversations`);
      const conversationsList = listResponse;
      
      console.log(`Found ${conversationsList.length} conversations to fetch`);
      console.log(`Download settings: Images: ${CONFIG.downloadImages ? 'YES' : 'NO'}, Attachments: ${CONFIG.downloadAttachments ? 'YES' : 'NO'}, PDFs: ${CONFIG.downloadPDFs ? 'YES' : 'NO'}`);
      
      const allConversations = [];
      let completed = 0;
      let failures = 0;
      let fileSuccesses = 0;
      let fileFailures = 0;
      const folderContents = {};
      
      // Create a date string for the export
      const now = new Date();
      const dateString = now.toISOString()
        .slice(0, 10)  // Get YYYY-MM-DD
        + 'T'
        + now.getHours().toString().padStart(2, '0')
        + now.getMinutes().toString().padStart(2, '0')
        + '+'
        + (now.getTimezoneOffset()/-60);
      
      const exportFolderName = `${dateString}_claude_export`;
      
      // Calculate rough ETA variables
      const startTime = Date.now();
      
      for (let i = 0; i < conversationsList.length; i += batchSize) {
        const chunk = conversationsList.slice(i, i + batchSize);
        
        const chunkPromises = chunk.map(async conv => {
          try {
            const conversation = await fetchWithRetry(`https://claude.ai/api/organizations/${organizationId}/chat_conversations/${conv.uuid}?tree=True&rendering_mode=messages&render_all_tools=true`);
            
            const isoDate = new Date(conversation.created_at).toISOString().slice(0, 10);
            
            // Create folder name based on conversation title or date if no title
            let baseName = conversation.name && conversation.name.trim() 
              ? sanitizeFileName(conversation.name).slice(0, 50) // Sanitize and limit length
              : `Untitled`;
            
            // Add uuid to ensure uniqueness
            const shortUuid = conversation.uuid.slice(0, 8);
            const folderName = `${isoDate}_${baseName}_${shortUuid}`;
            
            // Create folder structure
            folderContents[folderName] = {
              conversation: JSON.stringify(conversation, null, 2),
              files: {}
            };
            
            // Download all media files
            const mediaPromises = [];
            
            // Process all messages to find files and attachments
            for (const message of conversation.chat_messages) {
              // Handle files_v2 (images, PDFs, etc)
              if (message.files_v2 && message.files_v2.length > 0) {
                for (const file of message.files_v2) {
                  // Handle images using preview_url
                  if (CONFIG.downloadImages && file.file_kind === 'image' && file.preview_url) {
                    const fileExt = file.file_name.split('.').pop() || 'png';
                    const origName = file.file_name.substring(0, file.file_name.lastIndexOf('.'));
                    const sanitizedName = sanitizeFileName(origName).slice(0, 30);
                    const fileName = `${sanitizedName}_${file.file_uuid}.${fileExt}`;
                    
                    mediaPromises.push(
                      (async () => {
                        const blob = await downloadFileWithRetry(file.preview_url);
                        if (blob) {
                          folderContents[folderName].files[fileName] = blob;
                          fileSuccesses++;
                        } else {
                          fileFailures++;
                          console.warn(`Failed to download image: ${file.file_uuid} after multiple retries`);
                        }
                      })()
                    );
                  }
                  
                  // Handle PDFs using document_asset.url
                  if (CONFIG.downloadPDFs && file.file_kind === 'document' && file.document_asset && file.document_asset.url) {
                    const fileExt = file.file_name.split('.').pop() || 'pdf';
                    const origName = file.file_name.substring(0, file.file_name.lastIndexOf('.'));
                    const sanitizedName = sanitizeFileName(origName).slice(0, 30);
                    const fileName = `${sanitizedName}_${file.file_uuid}.${fileExt}`;
                    
                    mediaPromises.push(
                      (async () => {
                        const blob = await downloadFileWithRetry(file.document_asset.url);
                        if (blob) {
                          folderContents[folderName].files[fileName] = blob;
                          fileSuccesses++;
                        } else {
                          fileFailures++;
                          console.warn(`Failed to download PDF: ${file.file_uuid} after multiple retries`);
                        }
                      })()
                    );
                  }
                }
              }
              
              // Handle attachments (text files)
              if (CONFIG.downloadAttachments && message.attachments && message.attachments.length > 0) {
                for (const attachment of message.attachments) {
                  // For text attachments, we can create a text file from the extracted_content
                  if (attachment.extracted_content) {
                    const fileExt = attachment.file_name.split('.').pop() || 'txt';
                    // Use original filename as prefix
                    const origName = attachment.file_name.substring(0, attachment.file_name.lastIndexOf('.'));
                    const sanitizedName = sanitizeFileName(origName).slice(0, 30); // Limit length
                    const fileName = `${sanitizedName}_${attachment.id}.${fileExt}`;
                    
                    // Create a text blob
                    const textBlob = new Blob([attachment.extracted_content], { type: 'text/plain' });
                    folderContents[folderName].files[fileName] = textBlob;
                    fileSuccesses++;
                  }
                }
              }
            }
            
            // Wait for all media downloads
            await Promise.all(mediaPromises);
            
            return conversation;
          } catch (error) {
            failures++;
            console.error(`Failed to fetch conversation ${conv.uuid}:`, error);
            return null;
          }
        });
        
        const results = (await Promise.all(chunkPromises)).filter(r => r !== null);
        allConversations.push(...results);
        
        completed += chunk.length;
        
        // Calculate ETA
        const elapsedMs = Date.now() - startTime;
        const msPerConversation = elapsedMs / completed;
        const remainingConversations = conversationsList.length - completed;
        const estimatedRemainingMs = msPerConversation * remainingConversations;
        
        // Format the ETA in minutes and seconds
        const etaMinutes = Math.floor(estimatedRemainingMs / 60000);
        const etaSeconds = Math.floor((estimatedRemainingMs % 60000) / 1000);
        const etaFormatted = `${etaMinutes}m ${etaSeconds}s`;
        
        console.log(`Progress: ${completed}/${conversationsList.length} conversations (${Math.round(completed/conversationsList.length*100)}%) - Files: ${fileSuccesses} ok, ${fileFailures} failed - ETA: ${etaFormatted}`);
        
        if (i + batchSize < conversationsList.length) {
          await new Promise(resolve => setTimeout(resolve, delayMs));
        }
      }
      
      console.log(`Fetch complete! Successfully got ${allConversations.length} conversations, ${failures} failed - Files: ${fileSuccesses} succeeded, ${fileFailures} failed`);
      
      // Prepare master JSON
      const masterJsonString = JSON.stringify(allConversations, null, 2);
      
      // Create zip file
      const zip = new JSZip();
      
      // Add master JSON to root
      zip.file(`${exportFolderName}.json`, masterJsonString);
      
      // Add each conversation and its files
      for (const [folderName, content] of Object.entries(folderContents)) {
        const folder = zip.folder(folderName);
        folder.file(`conversation.json`, content.conversation);
        
        // Add files
        for (const [fileName, fileBlob] of Object.entries(content.files)) {
          folder.file(fileName, fileBlob);
        }
      }
      
      // Generate the zip file
      console.log("Creating zip file...");
      zip.generateAsync({type: "blob"})
        .then(function(content) {
          const url = window.URL.createObjectURL(content);
          const link = document.createElement('a');
          link.href = url;
          link.download = `${exportFolderName}.zip`;
          link.click();
          window.URL.revokeObjectURL(url);
          console.log('Download complete!');
        });
      
    } catch (error) {
      console.error('Error:', error);
    }
  }

  // Run with configured settings
  downloadAllConversations();
})();