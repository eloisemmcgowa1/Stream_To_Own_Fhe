pragma solidity ^0.8.24;

import { FHE, euint32, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract StreamToOwnFhe is SepoliaConfig {
    using FHE for euint32;
    using FHE for ebool;

    address public owner;
    mapping(address => bool) public isProvider;
    bool public paused;
    uint256 public cooldownSeconds;
    mapping(address => uint256) public lastSubmissionTime;
    mapping(address => uint256) public lastDecryptionRequestTime;

    uint256 public currentBatchId;
    mapping(uint256 => bool) public isBatchOpen;
    mapping(uint256 => mapping(address => euint32)) public encryptedListeningTimes;
    mapping(uint256 => mapping(address => euint32)) public encryptedThresholds;

    struct DecryptionContext {
        uint256 batchId;
        address user;
        bytes32 stateHash;
        bool processed;
    }
    mapping(uint256 => DecryptionContext) public decryptionContexts;

    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event ProviderAdded(address indexed provider);
    event ProviderRemoved(address indexed provider);
    event PauseToggled(bool paused);
    event CooldownSecondsSet(uint256 oldCooldownSeconds, uint256 newCooldownSeconds);
    event BatchOpened(uint256 indexed batchId);
    event BatchClosed(uint256 indexed batchId);
    event ListeningTimeSubmitted(uint256 indexed batchId, address indexed user);
    event ThresholdSet(uint256 indexed batchId, address indexed user);
    event DecryptionRequested(uint256 indexed requestId, uint256 indexed batchId, address indexed user);
    event NftMinted(uint256 indexed requestId, uint256 indexed batchId, address indexed user);

    error NotOwner();
    error NotProvider();
    error Paused();
    error CooldownActive();
    error BatchNotOpen();
    error InvalidBatch();
    error ReplayAttempt();
    error StateMismatch();
    error NotEnoughListeningTime();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyProvider() {
        if (!isProvider[msg.sender]) revert NotProvider();
        _;
    }

    modifier whenNotPaused() {
        if (paused) revert Paused();
        _;
    }

    modifier checkCooldown(address _user, mapping(address => uint256) storage _lastTime) {
        if (block.timestamp < _lastTime[_user] + cooldownSeconds) {
            revert CooldownActive();
        }
        _;
    }

    constructor() {
        owner = msg.sender;
        isProvider[owner] = true;
        cooldownSeconds = 60;
        currentBatchId = 1;
        isBatchOpen[currentBatchId] = true;
        emit ProviderAdded(owner);
        emit BatchOpened(currentBatchId);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }

    function addProvider(address provider) external onlyOwner {
        if (!isProvider[provider]) {
            isProvider[provider] = true;
            emit ProviderAdded(provider);
        }
    }

    function removeProvider(address provider) external onlyOwner {
        if (isProvider[provider]) {
            isProvider[provider] = false;
            emit ProviderRemoved(provider);
        }
    }

    function setPaused(bool _paused) external onlyOwner {
        paused = _paused;
        emit PauseToggled(_paused);
    }

    function setCooldownSeconds(uint256 _cooldownSeconds) external onlyOwner {
        emit CooldownSecondsSet(cooldownSeconds, _cooldownSeconds);
        cooldownSeconds = _cooldownSeconds;
    }

    function openBatch() external onlyOwner {
        currentBatchId++;
        isBatchOpen[currentBatchId] = true;
        emit BatchOpened(currentBatchId);
    }

    function closeBatch(uint256 batchId) external onlyOwner {
        if (!isBatchOpen[batchId]) revert InvalidBatch();
        isBatchOpen[batchId] = false;
        emit BatchClosed(batchId);
    }

    function submitListeningTime(
        uint256 batchId,
        euint32 encryptedTime,
        euint32 encryptedThreshold
    ) external onlyProvider whenNotPaused checkCooldown(msg.sender, lastSubmissionTime) {
        if (!isBatchOpen[batchId]) revert BatchNotOpen();
        if (!encryptedTime.isInitialized()) revert NotEnoughListeningTime();
        if (!encryptedThreshold.isInitialized()) revert NotEnoughListeningTime();

        encryptedListeningTimes[batchId][msg.sender] = encryptedTime;
        encryptedThresholds[batchId][msg.sender] = encryptedThreshold;
        lastSubmissionTime[msg.sender] = block.timestamp;
        emit ListeningTimeSubmitted(batchId, msg.sender);
    }

    function setThreshold(
        uint256 batchId,
        euint32 encryptedThreshold
    ) external onlyProvider whenNotPaused checkCooldown(msg.sender, lastSubmissionTime) {
        if (!isBatchOpen[batchId]) revert BatchNotOpen();
        if (!encryptedThreshold.isInitialized()) revert NotEnoughListeningTime();

        encryptedThresholds[batchId][msg.sender] = encryptedThreshold;
        lastSubmissionTime[msg.sender] = block.timestamp;
        emit ThresholdSet(batchId, msg.sender);
    }

    function requestNftMint(uint256 batchId) external whenNotPaused checkCooldown(msg.sender, lastDecryptionRequestTime) {
        if (!isBatchOpen[batchId]) revert BatchNotOpen();
        euint32 memory encryptedTime = encryptedListeningTimes[batchId][msg.sender];
        euint32 memory encryptedThreshold = encryptedThresholds[batchId][msg.sender];

        if (!encryptedTime.isInitialized()) revert NotEnoughListeningTime();
        if (!encryptedThreshold.isInitialized()) revert NotEnoughListeningTime();

        ebool memory condition = encryptedTime.ge(encryptedThreshold);
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = condition.toBytes32();

        bytes32 stateHash = _hashCiphertexts(cts);
        uint256 requestId = FHE.requestDecryption(cts, this.myCallback.selector);

        decryptionContexts[requestId] = DecryptionContext({
            batchId: batchId,
            user: msg.sender,
            stateHash: stateHash,
            processed: false
        });
        lastDecryptionRequestTime[msg.sender] = block.timestamp;
        emit DecryptionRequested(requestId, batchId, msg.sender);
    }

    function myCallback(
        uint256 requestId,
        bytes memory cleartexts,
        bytes memory proof
    ) public {
        if (decryptionContexts[requestId].processed) revert ReplayAttempt();

        DecryptionContext memory ctx = decryptionContexts[requestId];
        bytes32[] memory cts = new bytes32[](1);
        ebool memory condition = ebool.wrap(FHE.asEuint32(encryptedListeningTimes[ctx.batchId][ctx.user].toBytes32()).sub(encryptedThresholds[ctx.batchId][ctx.user]).isZero());
        cts[0] = condition.toBytes32();
        bytes32 currentHash = _hashCiphertexts(cts);

        if (currentHash != ctx.stateHash) revert StateMismatch();
        FHE.checkSignatures(requestId, cleartexts, proof);

        (bool conditionCleartext) = abi.decode(cleartexts, (bool));
        if (conditionCleartext) {
            emit NftMinted(requestId, ctx.batchId, ctx.user);
        } else {
            revert NotEnoughListeningTime();
        }
        decryptionContexts[requestId].processed = true;
    }

    function _hashCiphertexts(bytes32[] memory cts) internal pure returns (bytes32) {
        return keccak256(abi.encode(cts, address(this)));
    }

    function _initIfNeeded(euint32 s) internal pure returns (euint32) {
        return s.isInitialized() ? s : FHE.asEuint32(0);
    }

    function _requireInitialized(euint32 s) internal pure {
        if (!s.isInitialized()) revert NotEnoughListeningTime();
    }
}