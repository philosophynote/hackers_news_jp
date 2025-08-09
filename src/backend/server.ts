import express from 'express';
import { ApiResponse } from '../shared/types';

const app = express();
const PORT = process.env.PORT || 3001;

app.use(express.json());

app.get('/api/health', (req, res) => {
  const response: ApiResponse<{ status: string }> = {
    success: true,
    data: { status: 'OK' }
  };
  res.json(response);
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});