import express from 'express'

const app = express()

app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*')
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.header('Access-Control-Allow-Headers', 'Content-Type')
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200)
  }
  next()
})

app.use(express.json())

interface LoginPayload {
  student_id: string
  token: string
  user_id: number
}

let currentPayload: LoginPayload | null = null

app.post('/webhook/login', (req, res) => {
  const payload = req.body as LoginPayload
  console.log('[Webhook] Received login:', payload)
  currentPayload = payload
  res.json({ success: true })
})

app.get('/status', (req, res) => {
  if (currentPayload) {
    res.json({ success: true, payload: currentPayload })
    currentPayload = null
  } else {
    res.json({ success: false })
  }
})

const port = parseInt(process.argv[2] || '60401')
const host = process.argv[3] || '127.0.0.1'

app.listen(port, host, () => {
  console.log(`[Webhook] Server running at http://${host}:${port}`)
})
