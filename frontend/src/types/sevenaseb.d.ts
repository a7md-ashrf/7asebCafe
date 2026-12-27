interface Window {
  sevenaseb?: {
    getAppInfo: () => Promise<{
      name: string;
      version: string;
      platform: string;
    }>;
  };
}
