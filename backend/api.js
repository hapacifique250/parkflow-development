const crypto = require('crypto');

// 1. Paste your Primary Subscription Key from the portal here:
const subscriptionKey = '0170873fc2df423b992f5b48a8523bc9'; 

// 2. Generate a valid API User ID (UUID v4)
const apiUserId = crypto.randomUUID();

async function setupMomo() {
    try {
        console.log("====================================================");
        console.log(`MOMO_API_USER=${apiUserId}`);

        // 3. Provision the API User
        const createUserResponse = await fetch('https://mtn.com', {
            method: 'POST',
            headers: {
                'X-Reference-Id': apiUserId,
                'Ocp-Apim-Subscription-Key': subscriptionKey,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ providerCallbackHost: '127.0.0.1' })
        });

        if (createUserResponse.status !== 201) {
            throw new Error(`Failed to create API User. Status: ${createUserResponse.status}`);
        }

        // 4. Generate the API Key
        const createKeyResponse = await fetch(`https://mtn.com/${apiUserId}/apikey`, {
            method: 'POST',
            headers: {
                'Ocp-Apim-Subscription-Key': subscriptionKey
            }
        });

        const data = await createKeyResponse.json();
        console.log(`MOMO_API_KEY=${data.apiKey}`);
        console.log("====================================================");
    } catch (error) {
        console.error("Error setting up MoMo credentials:", error.message);
    }
}

setupMomo();
