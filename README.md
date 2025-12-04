# Stream To Own: A Privacy-Preserving Music NFT Platform

Stream To Own is an innovative music NFT platform that utilizes **Zama's Fully Homomorphic Encryption technology** to create a revolutionary experience for music lovers and artists alike. This platform allows fans to listen to songs while securely encrypting their listening history. Once they reach a certain threshold of listening time, they can privately mint an NFT representing partial ownership of that music track.

## The Challenge

In today's digital music landscape, fans often feel disconnected from artists and are left without tangible value for their support. The existing systems lack privacy and efficiency, making it difficult for listeners to convert their engagement into ownership. The challenge lies in creating a seamless way for fans to invest in the music they love while maintaining their privacy.

## Zama's FHE Solution

Zama's Fully Homomorphic Encryption (FHE) technology addresses this challenge by allowing data to be processed without revealing it. This is implemented through Zama's open-source libraries, such as **Concrete** and **TFHE-rs**, enabling the secure handling of users' listening histories. With these tools, the platform can verify ownership conditions using homomorphic proofs while keeping sensitive information confidential. This encourages deeper connections between fans and artists, fostering a more robust and engaging creator economy.

## Main Features

- **Encrypted Listening History**: All user listening data is encrypted using FHE, ensuring complete privacy.
- **Ownership Verification**: The conditions for ownership are verified without revealing user data, creating a seamless experience for fans.
- **NFT Minting**: Convert listening behavior into digital ownership through an automated and privacy-preserving NFT minting process.
- **Fan-Artist Connection**: Strengthen the bond between fans and artists, allowing them to share in the success of the music they love.

## Technology Stack

- **Zama SDK**: Core component for confidential computing and encrypted data management.
- **Node.js**: JavaScript runtime for building the application backend.
- **Hardhat/Foundry**: Development environment for Ethereum smart contracts.
- **Solidity**: Programming language for Ethereum smart contracts.
  
## Project Directory Structure

Here’s how the project is structured:

```
Stream_To_Own_Fhe/
│
├── contracts/
│   └── Stream_To_Own.sol
│
├── scripts/
│   ├── deploy.js
│   └── mintNFT.js
│
├── test/
│   ├── StreamToOwn.test.js
│   └── helpers.js
│
├── package.json
├── hardhat.config.js
└── README.md
```

## Getting Started

To set up the Stream To Own platform, follow these instructions:

1. Ensure you have **Node.js** installed on your system.
2. Set up your project directory (do not use `git clone`).
3. Open the terminal and navigate to your project folder.
4. Initialize your project with `npm`:
   ```bash
   npm init -y
   ```
5. Install the necessary dependencies, including the Zama FHE libraries:
   ```bash
   npm install
   ```

## Building & Running the Platform

Once you've installed the dependencies, you can compile and run the project with the following commands:

1. **Compile Smart Contracts**:
   ```bash
   npx hardhat compile
   ```

2. **Deploy Smart Contracts**:
   ```bash
   npx hardhat run scripts/deploy.js
   ```

3. **Mint an NFT** (example command):
   ```bash
   npx hardhat run scripts/mintNFT.js
   ```

## Example Code Snippet

Here is a simple code snippet illustrating how to mint an NFT after reaching the required listening time threshold:

```javascript
async function mintNFT(userId, trackId) {
    const contract = await ethers.getContractAt("Stream_To_Own", contractAddress);
    
    // Check if user has reached the threshold
    const hasReachedThreshold = await contract.checkThreshold(userId, trackId);
    
    if (hasReachedThreshold) {
        const tx = await contract.mintNFT(userId, trackId);
        await tx.wait();
        console.log(`NFT minted for user: ${userId}, track: ${trackId}`);
    } else {
        console.log("Listening threshold not reached yet.");
    }
}
```

## Acknowledgements

**Powered by Zama**: A big thank you to the Zama team for their pioneering contributions to the field of confidential computing. Their groundbreaking open-source tools make building secure and privacy-preserving blockchain applications like Stream To Own possible. Together, we are redefining the relationship between artists and fans in the digital music landscape.
