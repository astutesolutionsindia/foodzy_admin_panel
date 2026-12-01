import axios from 'axios';

const api = axios.create({
  baseURL: 'https://api.foodzy.in/api',
});

// Automatically inject auth token and Super Admin zone scope header
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('adminToken');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  const selectedZone = localStorage.getItem('adminSelectedZone');
  if (selectedZone && selectedZone !== 'ALL') {
    config.headers['X-Admin-Zone'] = selectedZone;
  }
  return config;
});

export default api;
