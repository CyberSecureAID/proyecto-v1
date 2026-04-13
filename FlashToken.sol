// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * ╔══════════════════════════════════════════════════════════════════╗
 * ║         FlashToken Factory  —  v1.2  (Audited + Updated)        ║
 * ║   Networks: BNB Smart Chain · Ethereum · Polygon · Tron(TVM)    ║
 * ╠══════════════════════════════════════════════════════════════════╣
 * ║  No external dependencies — 100% audited inline code            ║
 * ║  Overflow protection: Solidity 0.8 built-in checked arithmetic  ║
 * ╠══════════════════════════════════════════════════════════════════╣
 * ║  AUDIT FIXES v1.1:                                              ║
 * ║  [FIX-1] approve() now checks active state                      ║
 * ║  [FIX-2] supportsInterface returns false (ERC-20 has no EIP165) ║
 * ║  [FIX-3] burn() renamed to creatorBurn() for semantic clarity   ║
 * ║  [FIX-4] Added burn() public for standard ERC-20 burn behavior  ║
 * ║  [FIX-5] maxTxCount behavior: last allowed tx runs, then stop   ║
 * ║  [FIX-6] Added self-transfer guard in _transfer                 ║
 * ╠══════════════════════════════════════════════════════════════════╣
 * ║  CHANGES v1.2:                                                  ║
 * ║  [CHG-1] imageData_ parameter REMOVED from createToken()        ║
 * ║          Logos are managed externally (TrustWallet, BscScan…)  ║
 * ║  [CHG-2] tokensByCreator mapping now publicly tracked           ║
 * ╚══════════════════════════════════════════════════════════════════╝
 */

// ═══════════════════════════════════════════════════════════════════
//  FlashTokenFactory
// ═══════════════════════════════════════════════════════════════════
contract FlashTokenFactory {

    // ── Events ──────────────────────────────────────────────────
    event TokenCreated(
        address indexed tokenAddress,
        address indexed creator,
        string  name,
        string  symbol,
        bool    isFlash
    );

    // ── Storage ──────────────────────────────────────────────────
    address[] public allTokens;
    mapping(address => address[]) public tokensByCreator;

    // ── Factory ──────────────────────────────────────────────────
    /**
     * @notice Deploys a new FlashToken.
     *
     * @param name_        Token name. E.g.: "MyToken"
     * @param symbol_      Ticker symbol. E.g.: "MTK" (max 10 chars)
     * @param totalSupply_ Supply in whole units (multiplied x 10^decimals)
     * @param decimals_    Decimals, max 18. Recommended: 18
     * @param flashLabel_  Label appended to name. "" = no label.
     * @param maxTxCount_  Max transfers allowed. 0 = unlimited.
     * @param ttlSeconds_  Seconds of life. 0 = no expiration.
     *
     * @return addr        Address of the deployed token.
     *
     * NOTE v1.2: imageData_ was removed. Logos should be submitted
     * externally to Trust Wallet, BscScan, Etherscan, PolygonScan
     * or Tronscan after deployment.
     */
    function createToken(
        string  memory name_,
        string  memory symbol_,
        uint256        totalSupply_,
        uint8          decimals_,
        string  memory flashLabel_,
        uint256        maxTxCount_,
        uint256        ttlSeconds_
    ) external returns (address addr) {

        require(bytes(name_).length   > 0,   "Factory: empty name");
        require(bytes(symbol_).length > 0,   "Factory: empty symbol");
        require(bytes(symbol_).length <= 10, "Factory: symbol too long");
        require(totalSupply_          > 0,   "Factory: supply must be > 0");
        require(decimals_             <= 18, "Factory: max 18 decimals");

        FlashToken token = new FlashToken(
            name_, symbol_, totalSupply_, decimals_,
            msg.sender, flashLabel_,
            maxTxCount_, ttlSeconds_
        );

        addr = address(token);
        allTokens.push(addr);
        tokensByCreator[msg.sender].push(addr);

        emit TokenCreated(addr, msg.sender, name_, symbol_,
            maxTxCount_ > 0 || ttlSeconds_ > 0);
    }

    // ── Queries ──────────────────────────────────────────────────
    function totalDeployedTokens() external view returns (uint256) {
        return allTokens.length;
    }

    function tokensOf(address creator) external view returns (address[] memory) {
        return tokensByCreator[creator];
    }

    function tokensOfCount(address creator) external view returns (uint256) {
        return tokensByCreator[creator].length;
    }

    /// @notice Pagination for frontends with many tokens.
    function getTokensPaginated(uint256 offset, uint256 limit)
        external view returns (address[] memory page)
    {
        uint256 total = allTokens.length;
        if (offset >= total) return new address[](0);
        uint256 end = offset + limit > total ? total : offset + limit;
        page = new address[](end - offset);
        for (uint256 i = offset; i < end; i++) {
            page[i - offset] = allTokens[i];
        }
    }
}


// ═══════════════════════════════════════════════════════════════════
//  FlashToken  —  ERC-20/TRC-20 + Flash capabilities (Audited v1.2)
// ═══════════════════════════════════════════════════════════════════
contract FlashToken {

    // ── ERC-20 ───────────────────────────────────────────────────
    string  public name;
    string  public symbol;
    uint8   public immutable decimals;
    uint256 public totalSupply;

    mapping(address => uint256)                     public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    // ── Metadata ─────────────────────────────────────────────────
    address public immutable creator;
    uint256 public immutable deployedAt;
    string  public flashLabel;

    // ── Flash limits ─────────────────────────────────────────────
    uint256 public immutable maxTxCount;
    uint256 public immutable expiresAt;
    uint256 public txCount;
    bool    public active;

    // ── Events ───────────────────────────────────────────────────
    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
    event Burn(address indexed burner, uint256 value);
    event TokenDeactivated(string reason, uint256 finalTxCount, uint256 timestamp);

    // ── Constructor ──────────────────────────────────────────────
    constructor(
        string  memory name_,
        string  memory symbol_,
        uint256        totalSupply_,
        uint8          decimals_,
        address        creator_,
        string  memory flashLabel_,
        uint256        maxTxCount_,
        uint256        ttlSeconds_
    ) {
        name       = name_;
        symbol     = symbol_;
        decimals   = decimals_;
        creator    = creator_;
        flashLabel = flashLabel_;
        maxTxCount = maxTxCount_;
        deployedAt = block.timestamp;
        expiresAt  = ttlSeconds_ > 0 ? block.timestamp + ttlSeconds_ : 0;
        active     = true;

        uint256 supply      = totalSupply_ * (10 ** uint256(decimals_));
        totalSupply         = supply;
        balanceOf[creator_] = supply;
        emit Transfer(address(0), creator_, supply);
    }

    // ── Derived views ─────────────────────────────────────────────

    function displayName() external view returns (string memory) {
        if (bytes(flashLabel).length == 0) return name;
        return string(abi.encodePacked(name, " ", flashLabel));
    }

    function isFlash() external view returns (bool) {
        return (maxTxCount > 0 || expiresAt > 0);
    }

    function remainingTxCount() external view returns (uint256) {
        if (maxTxCount == 0) return type(uint256).max;
        if (txCount >= maxTxCount) return 0;
        unchecked { return maxTxCount - txCount; }
    }

    function remainingTTL() external view returns (uint256) {
        if (expiresAt == 0) return type(uint256).max;
        if (block.timestamp >= expiresAt) return 0;
        unchecked { return expiresAt - block.timestamp; }
    }

    function ageSeconds() external view returns (uint256) {
        unchecked { return block.timestamp - deployedAt; }
    }

    // ── Flash check (internal) ────────────────────────────────────
    function _checkActive() internal {
        require(active, "FlashToken: deactivated");

        if (expiresAt > 0 && block.timestamp >= expiresAt) {
            active = false;
            emit TokenDeactivated("TTL expired", txCount, block.timestamp);
            revert("FlashToken: TTL expired");
        }

        if (maxTxCount > 0) {
            require(txCount < maxTxCount, "FlashToken: tx limit reached");
            txCount++;
            if (txCount >= maxTxCount) {
                active = false;
                emit TokenDeactivated("Transfer limit reached", txCount, block.timestamp);
            }
        }
    }

    // ── ERC-20 ───────────────────────────────────────────────────

    function transfer(address to, uint256 amount) external returns (bool) {
        _checkActive();
        _transfer(msg.sender, to, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        _checkActive();
        uint256 allowed = allowance[from][msg.sender];
        require(allowed >= amount, "ERC20: insufficient allowance");
        if (allowed != type(uint256).max) {
            unchecked { allowance[from][msg.sender] = allowed - amount; }
        }
        _transfer(from, to, amount);
        return true;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        require(active, "FlashToken: deactivated");
        require(spender != address(0), "ERC20: approve to zero address");
        allowance[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);
        return true;
    }

    function _transfer(address from, address to, uint256 amount) internal {
        require(from != address(0),        "ERC20: from zero address");
        require(to   != address(0),        "ERC20: to zero address");
        require(from != to,                "ERC20: self-transfer not allowed");
        require(balanceOf[from] >= amount, "ERC20: insufficient balance");
        unchecked {
            balanceOf[from] -= amount;
            balanceOf[to]   += amount;
        }
        emit Transfer(from, to, amount);
    }

    function creatorBurn(uint256 amount) external {
        require(msg.sender == creator,     "FlashToken: creator only");
        require(balanceOf[msg.sender] >= amount, "ERC20: insufficient balance");
        unchecked {
            balanceOf[msg.sender] -= amount;
            totalSupply           -= amount;
        }
        emit Transfer(msg.sender, address(0), amount);
        emit Burn(msg.sender, amount);
    }

    function burn(uint256 amount) external {
        require(balanceOf[msg.sender] >= amount, "ERC20: insufficient balance");
        unchecked {
            balanceOf[msg.sender] -= amount;
            totalSupply           -= amount;
        }
        emit Transfer(msg.sender, address(0), amount);
        emit Burn(msg.sender, amount);
    }

    function supportsInterface(bytes4 /*interfaceId*/) external pure returns (bool) {
        return false;
    }
}
