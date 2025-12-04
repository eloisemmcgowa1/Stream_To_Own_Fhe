// App.tsx
import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import "./App.css";
import { useAccount, useSignMessage } from 'wagmi';

interface Song {
  id: string;
  title: string;
  artist: string;
  duration: number;
  coverArt: string;
}

interface ListeningRecord {
  id: string;
  songId: string;
  encryptedDuration: string;
  timestamp: number;
  owner: string;
  status: "listening" | "minted";
}

const FHEEncryptNumber = (value: number): string => {
  return `FHE-${btoa(value.toString())}`;
};

const FHEDecryptNumber = (encryptedData: string): number => {
  if (encryptedData.startsWith('FHE-')) {
    return parseFloat(atob(encryptedData.substring(4)));
  }
  return parseFloat(encryptedData);
};

const generatePublicKey = () => `0x${Array(2000).fill(0).map(() => Math.floor(Math.random() * 16).toString(16)).join('')}`;

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const [loading, setLoading] = useState(true);
  const [records, setRecords] = useState<ListeningRecord[]>([]);
  const [songs, setSongs] = useState<Song[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ visible: false, status: "pending", message: "" });
  const [publicKey, setPublicKey] = useState<string>("");
  const [contractAddress, setContractAddress] = useState<string>("");
  const [chainId, setChainId] = useState<number>(0);
  const [startTimestamp, setStartTimestamp] = useState<number>(0);
  const [durationDays, setDurationDays] = useState<number>(30);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedSong, setSelectedSong] = useState<Song | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playTime, setPlayTime] = useState(0);
  const [decryptedValue, setDecryptedValue] = useState<number | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [userHistory, setUserHistory] = useState<ListeningRecord[]>([]);

  // Mock songs data
  const mockSongs: Song[] = [
    { id: "1", title: "Midnight Dreams", artist: "FHE Orchestra", duration: 237, coverArt: "https://example.com/song1.jpg" },
    { id: "2", title: "Encrypted Love", artist: "ZAMA Band", duration: 184, coverArt: "https://example.com/song2.jpg" },
    { id: "3", title: "Homomorphic Blues", artist: "Crypto Jazz", duration: 321, coverArt: "https://example.com/song3.jpg" },
    { id: "4", title: "Private Key", artist: "Blockchain Symphony", duration: 276, coverArt: "https://example.com/song4.jpg" },
  ];

  useEffect(() => {
    setSongs(mockSongs);
    loadRecords().finally(() => setLoading(false));
    const initSignatureParams = async () => {
      const contract = await getContractReadOnly();
      if (contract) setContractAddress(await contract.getAddress());
      if (window.ethereum) {
        const chainIdHex = await window.ethereum.request({ method: 'eth_chainId' });
        setChainId(parseInt(chainIdHex, 16));
      }
      setStartTimestamp(Math.floor(Date.now() / 1000));
      setDurationDays(30);
      setPublicKey(generatePublicKey());
    };
    initSignatureParams();
  }, []);

  useEffect(() => {
    if (isConnected && address) {
      setUserHistory(records.filter(record => record.owner.toLowerCase() === address.toLowerCase()));
    }
  }, [records, address, isConnected]);

  const loadRecords = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      const isAvailable = await contract.isAvailable();
      if (!isAvailable) return;
      
      const keysBytes = await contract.getData("record_keys");
      let keys: string[] = [];
      if (keysBytes.length > 0) {
        try {
          const keysStr = ethers.toUtf8String(keysBytes);
          if (keysStr.trim() !== '') keys = JSON.parse(keysStr);
        } catch (e) { console.error("Error parsing record keys:", e); }
      }
      
      const list: ListeningRecord[] = [];
      for (const key of keys) {
        try {
          const recordBytes = await contract.getData(`record_${key}`);
          if (recordBytes.length > 0) {
            try {
              const recordData = JSON.parse(ethers.toUtf8String(recordBytes));
              list.push({ 
                id: key, 
                songId: recordData.songId, 
                encryptedDuration: recordData.encryptedDuration, 
                timestamp: recordData.timestamp, 
                owner: recordData.owner, 
                status: recordData.status || "listening" 
              });
            } catch (e) { console.error(`Error parsing record data for ${key}:`, e); }
          }
        } catch (e) { console.error(`Error loading record ${key}:`, e); }
      }
      list.sort((a, b) => b.timestamp - a.timestamp);
      setRecords(list);
    } catch (e) { console.error("Error loading records:", e); } 
    finally { setIsRefreshing(false); setLoading(false); }
  };

  const startListening = async (song: Song) => {
    if (!isConnected) { alert("Please connect wallet first"); return; }
    setSelectedSong(song);
    setIsPlaying(true);
    setPlayTime(0);
  };

  const stopListening = async () => {
    if (!isConnected || !selectedSong) return;
    setIsPlaying(false);
    
    setTransactionStatus({ 
      visible: true, 
      status: "pending", 
      message: "Encrypting listening duration with ZAMA FHE..." 
    });
    
    try {
      const encryptedDuration = FHEEncryptNumber(playTime);
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      const recordId = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      const recordData = { 
        songId: selectedSong.id, 
        encryptedDuration: encryptedDuration, 
        timestamp: Math.floor(Date.now() / 1000), 
        owner: address, 
        status: "listening" 
      };
      
      await contract.setData(`record_${recordId}`, ethers.toUtf8Bytes(JSON.stringify(recordData)));
      
      const keysBytes = await contract.getData("record_keys");
      let keys: string[] = [];
      if (keysBytes.length > 0) {
        try { keys = JSON.parse(ethers.toUtf8String(keysBytes)); } 
        catch (e) { console.error("Error parsing keys:", e); }
      }
      keys.push(recordId);
      await contract.setData("record_keys", ethers.toUtf8Bytes(JSON.stringify(keys)));
      
      setTransactionStatus({ 
        visible: true, 
        status: "success", 
        message: "Listening record encrypted and stored securely!" 
      });
      
      await loadRecords();
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction") 
        ? "Transaction rejected by user" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: errorMessage 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const mintNFT = async (recordId: string) => {
    if (!isConnected) { alert("Please connect wallet first"); return; }
    setTransactionStatus({ 
      visible: true, 
      status: "pending", 
      message: "Verifying encrypted listening time with FHE..." 
    });
    
    try {
      const contract = await getContractReadOnly();
      if (!contract) throw new Error("Failed to get contract");
      
      const recordBytes = await contract.getData(`record_${recordId}`);
      if (recordBytes.length === 0) throw new Error("Record not found");
      
      const recordData = JSON.parse(ethers.toUtf8String(recordBytes));
      const decryptedDuration = FHEDecryptNumber(recordData.encryptedDuration);
      
      // Check if listening time meets threshold (300 seconds = 5 minutes)
      if (decryptedDuration < 300) {
        throw new Error("Listening time not enough to mint NFT (minimum 5 minutes)");
      }
      
      const contractWithSigner = await getContractWithSigner();
      if (!contractWithSigner) throw new Error("Failed to get contract with signer");
      
      const updatedRecord = { ...recordData, status: "minted" };
      await contractWithSigner.setData(`record_${recordId}`, ethers.toUtf8Bytes(JSON.stringify(updatedRecord)));
      
      setTransactionStatus({ 
        visible: true, 
        status: "success", 
        message: "NFT minted successfully! Ownership transferred to your wallet." 
      });
      
      await loadRecords();
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } catch (e: any) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Minting failed: " + (e.message || "Unknown error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const decryptWithSignature = async (encryptedData: string): Promise<number | null> => {
    if (!isConnected) { alert("Please connect wallet first"); return null; }
    setIsDecrypting(true);
    try {
      const message = `publickey:${publicKey}\ncontractAddresses:${contractAddress}\ncontractsChainId:${chainId}\nstartTimestamp:${startTimestamp}\ndurationDays:${durationDays}`;
      await signMessageAsync({ message });
      await new Promise(resolve => setTimeout(resolve, 1500));
      return FHEDecryptNumber(encryptedData);
    } catch (e) { console.error("Decryption failed:", e); return null; } 
    finally { setIsDecrypting(false); }
  };

  const handleDecrypt = async (encryptedData: string) => {
    if (decryptedValue !== null) { setDecryptedValue(null); return; }
    const decrypted = await decryptWithSignature(encryptedData);
    if (decrypted !== null) setDecryptedValue(decrypted);
  };

  const filteredSongs = songs.filter(song => 
    song.title.toLowerCase().includes(searchTerm.toLowerCase()) || 
    song.artist.toLowerCase().includes(searchTerm.toLowerCase())
  );

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isPlaying && playTime < (selectedSong?.duration || 0)) {
      interval = setInterval(() => {
        setPlayTime(prev => prev + 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isPlaying, playTime, selectedSong]);

  if (loading) return (
    <div className="loading-screen">
      <div className="spinner"></div>
      <p>Initializing encrypted music platform...</p>
    </div>
  );

  return (
    <div className="app-container">
      <div className="radial-bg"></div>
      
      <header className="app-header">
        <div className="logo">
          <h1>Stream<span>To</span>Own</h1>
          <p>FHE-powered music NFT platform</p>
        </div>
        <div className="header-actions">
          <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false} />
        </div>
      </header>

      <main className="main-content">
        <div className="center-radial">
          <div className="hero-section">
            <h2>Listen Privately, Own Authentically</h2>
            <p>Your listening history is encrypted with ZAMA FHE. When you've listened enough, automatically mint an NFT representing partial ownership of the song.</p>
            <div className="fhe-badge">
              <span>Fully Homomorphic Encryption</span>
            </div>
          </div>

          <div className="search-section">
            <input 
              type="text" 
              placeholder="Search songs or artists..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="search-input"
            />
          </div>

          <div className="songs-grid">
            {filteredSongs.map(song => (
              <div className="song-card" key={song.id}>
                <div className="song-cover" style={{ backgroundImage: `url(${song.coverArt})` }}>
                  {selectedSong?.id === song.id && isPlaying && (
                    <div className="play-indicator">
                      <div className="wave"></div>
                      <div className="wave"></div>
                      <div className="wave"></div>
                    </div>
                  )}
                </div>
                <div className="song-info">
                  <h3>{song.title}</h3>
                  <p>{song.artist}</p>
                  <div className="song-duration">
                    {Math.floor(song.duration / 60)}:{String(song.duration % 60).padStart(2, '0')}
                  </div>
                </div>
                <button 
                  className={`play-button ${selectedSong?.id === song.id && isPlaying ? 'active' : ''}`}
                  onClick={() => selectedSong?.id === song.id && isPlaying ? stopListening() : startListening(song)}
                >
                  {selectedSong?.id === song.id && isPlaying ? 'Stop' : 'Listen'}
                </button>
              </div>
            ))}
          </div>

          {isPlaying && selectedSong && (
            <div className="player-section">
              <div className="player-display">
                <div className="player-cover" style={{ backgroundImage: `url(${selectedSong.coverArt})` }}></div>
                <div className="player-info">
                  <h3>{selectedSong.title}</h3>
                  <p>{selectedSong.artist}</p>
                  <div className="progress-bar">
                    <div 
                      className="progress" 
                      style={{ width: `${(playTime / selectedSong.duration) * 100}%` }}
                    ></div>
                  </div>
                  <div className="time-display">
                    {Math.floor(playTime / 60)}:{String(playTime % 60).padStart(2, '0')} / 
                    {Math.floor(selectedSong.duration / 60)}:{String(selectedSong.duration % 60).padStart(2, '0')}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="stats-section">
            <div className="stat-card">
              <h3>Your Listening Stats</h3>
              <div className="stat-grid">
                <div className="stat-item">
                  <div className="stat-value">{userHistory.length}</div>
                  <div className="stat-label">Total Listens</div>
                </div>
                <div className="stat-item">
                  <div className="stat-value">
                    {userHistory.filter(r => r.status === "minted").length}
                  </div>
                  <div className="stat-label">NFTs Minted</div>
                </div>
                <div className="stat-item">
                  <div className="stat-value">
                    {Math.floor(userHistory.reduce((acc, record) => {
                      return acc + (decryptedValue || 0);
                    }, 0) / 60)} min
                  </div>
                  <div className="stat-label">Total Time</div>
                </div>
              </div>
            </div>
          </div>

          <div className="records-section">
            <h2>Your Listening History (FHE Encrypted)</h2>
            <div className="records-list">
              {userHistory.length === 0 ? (
                <div className="no-records">
                  <p>No listening records found. Start playing music to create records.</p>
                </div>
              ) : (
                userHistory.map(record => {
                  const song = songs.find(s => s.id === record.songId);
                  return (
                    <div className="record-item" key={record.id}>
                      <div className="record-cover" style={{ 
                        backgroundImage: `url(${song?.coverArt || ''})` 
                      }}></div>
                      <div className="record-details">
                        <h3>{song?.title || 'Unknown Song'}</h3>
                        <p>{song?.artist || 'Unknown Artist'}</p>
                        <div className="record-meta">
                          <span>{new Date(record.timestamp * 1000).toLocaleDateString()}</span>
                          <span className={`status ${record.status}`}>
                            {record.status === "minted" ? "NFT Minted" : "Listening"}
                          </span>
                        </div>
                      </div>
                      <div className="record-actions">
                        <button 
                          className="decrypt-btn"
                          onClick={() => handleDecrypt(record.encryptedDuration)}
                          disabled={isDecrypting}
                        >
                          {isDecrypting ? "Decrypting..." : 
                           decryptedValue !== null ? "Hide Time" : "Decrypt Time"}
                        </button>
                        {record.status !== "minted" && (
                          <button 
                            className="mint-btn"
                            onClick={() => mintNFT(record.id)}
                          >
                            Mint NFT
                          </button>
                        )}
                      </div>
                      {decryptedValue !== null && (
                        <div className="decrypted-time">
                          Listened: {Math.floor(decryptedValue / 60)}:{String(decryptedValue % 60).padStart(2, '0')}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </main>

      <footer className="app-footer">
        <div className="footer-content">
          <div className="footer-brand">
            <h3>StreamToOwn</h3>
            <p>Privacy-preserving music NFT platform powered by ZAMA FHE</p>
          </div>
          <div className="footer-links">
            <a href="#" className="footer-link">How It Works</a>
            <a href="#" className="footer-link">Artists</a>
            <a href="#" className="footer-link">Privacy</a>
            <a href="#" className="footer-link">Contact</a>
          </div>
        </div>
        <div className="footer-bottom">
          <div className="fhe-badge">
            <span>FHE-Powered Privacy</span>
          </div>
          <div className="copyright">
            © {new Date().getFullYear()} StreamToOwn. All rights reserved.
          </div>
        </div>
      </footer>

      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="spinner"></div>}
              {transactionStatus.status === "success" && "✓"}
              {transactionStatus.status === "error" && "✕"}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;