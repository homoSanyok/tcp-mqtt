import { createRoot } from 'react-dom/client';

import { Layout } from './src/Layout';
import './global.css';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(<Layout />);
}
