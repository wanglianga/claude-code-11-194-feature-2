import { createRoot } from 'react-dom/client';
import { SeamApp } from './SeamApp';
import { seamMetrics } from './metrics';
import '../styles.css';

// 指标单例在模块导入时即挂到 window.__SEAM_PROOF__，验收脚本可尽早读取。
void seamMetrics;

const container = document.getElementById('root');
if (!container) throw new Error('缺少 #root 挂载节点');

createRoot(container).render(<SeamApp />);
