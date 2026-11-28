import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  withCredentials: true,
  timeout: 180000,
});

export const AUTH_ERROR_EVENT = 'invoiceguard:unauthorized';

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const url = error.config?.url || '';

    if (status === 401 && !url.includes('/auth/login') && !url.includes('/auth/register')) {
      window.dispatchEvent(new CustomEvent(AUTH_ERROR_EVENT));
    }

    const message =
      error.response?.data?.message ||
      (error.code === 'ECONNABORTED'
        ? 'The request timed out. Please try again.'
        : error.message === 'Network Error'
          ? 'Cannot reach the API server. Is it running?'
          : 'Something went wrong. Please try again.');

    const details = error.response?.data?.error?.details;
    return Promise.reject(
      Object.assign(new Error(message), {
        status,
        code: error.response?.data?.error?.code,
        details: Array.isArray(details) ? details : [],
      })
    );
  }
);

export const fetchDocumentBlob = (invoiceId) =>
  api.get(`/invoices/${invoiceId}/document`, { responseType: 'blob' }).then((res) => res.data);

export const documentDownloadUrl = (invoiceId) =>
  `${api.defaults.baseURL}/invoices/${invoiceId}/document?download=1`;

export default api;
