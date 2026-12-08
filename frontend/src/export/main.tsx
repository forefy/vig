import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../styles/tokens.css'
import { Exported } from './Exported'
import { readEmbedded, blobUrls } from './embedded'

const data = readEmbedded(document)
const root = document.getElementById('root')
if (data && root) {
  createRoot(root).render(
    <StrictMode>
      <Exported report={data.report} visualSrc={blobUrls(data.visuals)} />
    </StrictMode>,
  )
}
