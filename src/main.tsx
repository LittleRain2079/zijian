import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { migrateLegacy } from './profiles'
import './styles.css'

// 旧版数据搬进默认档案，只跑一次；要在任何组件读取存储之前做完
migrateLegacy()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
