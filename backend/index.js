const express = require('express')
const bodyParser = require('body-parser')
const fs = require('fs')
const path = require('path')
const helmet = require('helmet')
const cors = require('cors')
const rateLimit = require('express-rate-limit')
const axios = require('axios')
const app = express()
const port = process.env.PORT || 3003

const DATA_DIR = path.join(__dirname, '..', 'data')
const ID_DIR = path.join(DATA_DIR, 'identities')
const WALLETS_DIR = path.join(DATA_DIR, 'wallets')
try { fs.mkdirSync(ID_DIR, { recursive: true }) } catch(e) {}
try { fs.mkdirSync(WALLETS_DIR, { recursive: true }) } catch(e) {}

const ubiEngine = require('./services/UBI-engine/ubi-service');
const civicWatch = require('./services/civicwatch-service');
const socialService = require('./services/social-service');

// Security Middleware
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  next();
});
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false
}))
app.use(cors({ 
  origin: process.env.CORS_ORIGIN || '*', 
  optionsSuccessStatus: 200 
}))

// Rate Limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 1000, // Increased for development telemetry
  standardHeaders: true,
  legacyHeaders: false,
})
app.use('/api/', (req, res, next) => {
  // Bypass rate limit for status checks
  if (req.path === '/miner/status' || req.path === '/status') return next();
  limiter(req, res, next);
});

app.use(bodyParser.json({ limit: '10mb' })) // Increased limit for image proofs
app.use('/api/social', socialService)

app.get('/api/status', (req, res) => {
  res.json({ status: 'rebuild-backend', time: new Date().toISOString() })
})

// --- Identity & Wallet ---

app.post('/api/identity', (req, res) => {
  try {
    const { did, username, publicKey } = req.body || {}
    if (!did || !publicKey) return res.status(400).json({ error: 'missing_fields' })
    const file = path.join(ID_DIR, `${encodeURIComponent(did)}.json`)
    fs.writeFileSync(file, JSON.stringify({ did, username, publicKey, createdAt: Date.now() }, null, 2))
    res.json({ stored: true, did })
  } catch (e) {
    res.status(500).json({ error: 'identity_failed', message: e.message })
  }
})

app.post('/api/wallet/backup', (req, res) => {
  try {
    const { did, encryptedBackup } = req.body || {}
    if (!did || !encryptedBackup) return res.status(400).json({ error: 'missing_fields' })
    const file = path.join(WALLETS_DIR, `${encodeURIComponent(did)}.backup.json`)
    fs.writeFileSync(file, JSON.stringify({ did, encryptedBackup, storedAt: Date.now() }, null, 2))
    res.json({ stored: true, did })
  } catch (e) {
    res.status(500).json({ error: 'wallet_failed', message: e.message })
  }
})

// --- CivicWatch Jobs ---

app.get('/api/jobs', (req, res) => {
  res.json(civicWatch.getJobs());
});

app.post('/api/jobs', (req, res) => {
    try {
        const job = civicWatch.createJob(req.body);
        res.json(job);
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/api/jobs/accept', (req, res) => {
  const { jobId, workerId } = req.body;
  try {
    const job = civicWatch.acceptJob(jobId, workerId);
    res.json(job);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post('/api/jobs/stream', (req, res) => {
    const { jobId, workerId, isStreaming } = req.body;
    try {
        const job = civicWatch.toggleStreaming(jobId, workerId, isStreaming);
        res.json(job);
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/api/civicwatch/media', (req, res) => {
  const requestedLimit = Number.parseInt(String(req.query.limit || '12'), 10);
  const limit = Number.isFinite(requestedLimit) ? Math.min(12, Math.max(1, requestedLimit)) : 12;
  res.json({ items: civicWatch.getSharedMedia(limit) });
});

app.get('/api/billboard/news', async (req, res, next) => {
  try {
    const [hackerNewsResult, federalRegisterResult] = await Promise.allSettled([
      axios.get('https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=20', { timeout: 8000 }),
      axios.get('https://www.federalregister.gov/api/v1/documents.json?per_page=20&order=newest', {
        timeout: 8000,
        headers: { 'User-Agent': 'CivicverseBillboards/1.0' }
      })
    ])
    const items = []
    const hackerNewsData = hackerNewsResult.status === 'fulfilled' ? hackerNewsResult.value.data : null
    const federalRegisterData = federalRegisterResult.status === 'fulfilled' ? federalRegisterResult.value.data : null
    if (hackerNewsData && Array.isArray(hackerNewsData.hits)) {
      for (const article of hackerNewsData.hits) {
        if (!article || typeof article !== 'object') continue
        const title = typeof article.title === 'string' ? article.title.trim() : ''
        if (!title) continue
        const articleId = String(article.objectID || title)
        const sourceUrl = typeof article.url === 'string' && /^https?:\/\//i.test(article.url)
          ? article.url
          : `https://news.ycombinator.com/item?id=${encodeURIComponent(articleId)}`
        items.push({
          id: `hn-${articleId}`,
          title,
          author: typeof article.author === 'string' ? article.author : 'Hacker News',
          category: /github|open.source|linux|free software|decentralized/i.test(title) ? 'OPEN SOURCE' : 'LIVE NEWS',
          sourceUrl
        })
      }
    }
    if (federalRegisterData && Array.isArray(federalRegisterData.results)) {
      for (const article of federalRegisterData.results) {
        if (!article || typeof article !== 'object') continue
        const title = typeof article.title === 'string' ? article.title.trim() : ''
        if (!title) continue
        const documentNumber = String(article.document_number || title)
        const sourceUrl = typeof article.html_url === 'string' &&
          /^https:\/\/(?:www\.)?federalregister\.gov\//i.test(article.html_url)
          ? article.html_url
          : `https://www.federalregister.gov/d/${encodeURIComponent(documentNumber)}`
        items.push({
          id: `federal-${documentNumber}`,
          title,
          author: Array.isArray(article.agency_names) && typeof article.agency_names[0] === 'string'
            ? article.agency_names[0]
            : 'Federal Register',
          category: 'CIVIC NEWS',
          sourceUrl
        })
      }
    }
    if (!items.length) {
      return res.status(502).json({
        error: 'billboard_news_unavailable',
        sources: {
          hackerNews: hackerNewsResult.status,
          federalRegister: federalRegisterResult.status
        }
      })
    }
    res.json({
      items,
      sources: {
        hackerNews: hackerNewsResult.status,
        federalRegister: federalRegisterResult.status
      }
    })
  } catch (error) {
    next(error)
  }
})

app.post('/api/jobs/verify', async (req, res) => {
  try {
    const { jobId, workerId, proofText, proofImage, gpsData, shareMedia } = req.body;
    const result = await civicWatch.submitVerification(jobId, workerId, proofText, proofImage, gpsData, shareMedia === true);
    
    // Result now includes payoutDetails if verified
    res.json({ success: true, result, payoutDetails: result.payoutDetails });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// --- Miner / Mining Control ---
const minerService = require('./services/miner-service');

app.get('/api/miner/status', async (req, res) => {
  try {
    const status = await minerService.getStatus();
    res.json(status);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/miner/start', async (req, res) => {
  try {
    const status = await minerService.start(req.body);
    res.json(status);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/miner/stop', (req, res) => {
  try {
    const status = minerService.stop();
    res.json(status);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/miner/config', (req, res) => {
  try {
    minerService.saveConfig(req.body);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// --- Governance & Treasury ---
const governanceService = require('./services/governance-service');
const aiService = require('./services/ai-service');

app.get('/api/ai/status', async (req, res) => {
  try {
    // Check if Ollama is responsive
    const options = {
      hostname: process.env.OLLAMA_HOST || 'ollama',
      port: 11434,
      path: '/api/tags',
      method: 'GET'
    };
    const http = require('http');
    const statusReq = http.request(options, (statusRes) => {
      let body = '';
      statusRes.on('data', (chunk) => body += chunk);
      statusRes.on('end', () => {
        try {
          const json = JSON.parse(body);
          const models = json.models || [];
          res.json({ 
            status: 'online', 
            model: aiService.model,
            availableModels: models.map(m => m.name)
          });
        } catch (e) {
          res.json({ status: 'offline', error: 'invalid_response' });
        }
      });
    });
    statusReq.on('error', () => res.json({ status: 'offline' }));
    statusReq.end();
  } catch (e) {
    res.json({ status: 'offline', error: e.message });
  }
});

app.get('/api/governance/status', (req, res) => {
  res.json({
    treasuryBalance: governanceService.getTreasuryBalance(),
    proposalCount: governanceService.getProposals().length
  });
});

app.get('/api/governance/proposals', (req, res) => {
  res.json(governanceService.getProposals());
});

app.post('/api/governance/proposals', (req, res) => {
    try {
        const prop = governanceService.createProposal(req.body);
        res.json(prop);
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/api/governance/vote', (req, res) => {
    try {
        const { proposalId, choice, voterId, weight, voterLevel } = req.body;
        // weight is the number of votes to add, voterLevel is identity level (1 or 2)
        const result = governanceService.vote(proposalId, choice, voterId, weight || 1, voterLevel || 1);
        res.json(result);
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/api/governance/execute', (req, res) => {
    try {
        const { proposalId } = req.body;
        const result = governanceService.executeProposal(proposalId);
        res.json(result);
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});



// --- Static Frontend Serving (if built) ---
const FRONTEND_DIST = path.join(__dirname, '..', 'frontend', 'dist');
if (fs.existsSync(FRONTEND_DIST)) {
  app.use(express.static(FRONTEND_DIST));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(FRONTEND_DIST, 'index.html'));
  });
}

app.listen(port, () => console.log(`Rebuild backend listening on ${port}`))
