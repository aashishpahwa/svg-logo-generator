import { Request, Response, NextFunction } from "express";

interface RateLimitStore {
  [key: string]: {
    count: number;
    resetTime: number;
  };
}

const store: RateLimitStore = {};

// Clean up expired entries every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const key in store) {
    if (store[key].resetTime < now) {
      delete store[key];
    }
  }
}, 5 * 60 * 1000);

export function rateLimit(options: {
  windowMs: number; // Time window in milliseconds
  max: number; // Max requests per window
  message?: string;
}) {
  return (req: Request, res: Response, next: NextFunction) => {
    // Use user ID if authenticated, otherwise IP
    // Note: req.user is populated by requireAuth middleware
    const key = (req as any).user?.id || req.ip || "unknown";
    
    const now = Date.now();
    
    if (!store[key]) {
      store[key] = {
        count: 1,
        resetTime: now + options.windowMs,
      };
      return next();
    }

    const record = store[key];

    if (now > record.resetTime) {
      // Window expired, reset
      record.count = 1;
      record.resetTime = now + options.windowMs;
      return next();
    }

    if (record.count >= options.max) {
      return res.status(429).json({
        error: options.message || "Too many requests, please try again later."
      });
    }

    record.count++;
    next();
  };
}
