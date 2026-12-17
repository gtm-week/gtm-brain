import React from 'react';
import { createRoot } from 'react-dom/client';
import Workspace from './workspace';
import './workspace.css';
const mount = document.createElement('div');
mount.id = 'live-workspace';
document.body.prepend(mount);
createRoot(mount).render(<Workspace native={window.brainNavigation} />);
