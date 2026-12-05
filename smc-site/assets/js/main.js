// Shafik Math Care — Storefront & Student Dashboard Entry Module
import { installStorefrontChrome } from './ui/chrome.js?v=40';
import './features/batches.js?v=40';
import './features/storefront.js?v=44';
import './features/cloud.js?v=44';
import './features/dashboard.js?v=44';
import { initExamsFeature } from './features/exams.js?v=45';
import './features/checkout.js?v=44';
import './features/gateway.js?v=40';

initExamsFeature();
installStorefrontChrome();
