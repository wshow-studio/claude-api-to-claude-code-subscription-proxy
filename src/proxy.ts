import axios, { AxiosRequestConfig, AxiosResponse } from 'axios';
import { Config } from './config';
import * as fs from 'fs';
import * as path from 'path';

export class ProxyHandler {
  constructor(private config: Config) {}

  public async proxyRequest(
    method: string,
    path: string,
    headers: Record<string, string>,
    body: any,
    logger?: any
  ): Promise<any> {
    const url = this.buildUrl(this.config.third_party_url, path);

    const filteredHeaders = { ...headers };
    delete filteredHeaders['host'];
    delete filteredHeaders['content-length'];

    logger?.info('Proxying request', {
      method,
      path,
      url,
      bodySize: body ? JSON.stringify(body).length : 0,
      hasAuthToken: !!this.config.auth_token,
      authTokenLength: this.config.auth_token.length,
      headersReceived: Object.keys(filteredHeaders),
    });

    const axiosConfig: AxiosRequestConfig = {
      method,
      url,
      headers: {
        ...filteredHeaders,
        'Authorization': `Bearer ${this.config.auth_token}`,
        'x-api-key': this.config.auth_token,
        'Content-Type': 'application/json',
      },
      data: body,
      responseType: 'stream',
      timeout: 60000,
      validateStatus: (status) => status >= 200 && status < 600,
    };

    try {
      const response = await axios(axiosConfig);

      logger?.info('Proxy response received', {
        status: response.status,
        statusText: response.statusText,
        headers: Object.keys(response.headers),
        contentType: response.headers['content-type'],
      });

      return response;
    } catch (error: any) {
      logger?.error('Proxy request error', {
        error: error.message,
        path,
        hasResponse: !!error.response,
        status: error.response?.status,
        responseData: error.response?.data ? 'has data' : 'no data',
      });

      if (error.response) {
        return error.response;
      }

      throw this.createErrorResponse(503, 'Service Unavailable');
    }
  }

  public async testConnection(): Promise<{ success: boolean; message: string }> {
    try {
      const url = this.buildUrl(this.config.third_party_url, '/models');
      const response = await axios.get(url, {
        headers: {
          'Authorization': `Bearer ${this.config.auth_token}`,
          'Content-Type': 'application/json',
          'x-api-key': this.config.auth_token,
        },
        timeout: 10000,
        validateStatus: () => true,
      });

      const responseData = response.data;

      if (response.status === 200) {
        return { success: true, message: 'Connection successful' };
      } else if (response.status === 401 || response.status === 403) {
        let errorMessage = `Authentication failed (${response.status})`;
        
        if (typeof responseData === 'object' && responseData?.error) {
          if (responseData.error.type === 'authentication_error') {
            errorMessage = `Authentication failed: ${responseData.error.message || 'Invalid API token'}`;
          }
        }
        
        return { success: false, message: errorMessage };
      } else {
        let errorMessage = `Server responded with status ${response.status}`;
        
        if (typeof responseData === 'object' && responseData?.error) {
          errorMessage = `${responseData.error.type || 'error'}: ${responseData.error.message || 'Unknown error'}`;
        } else if (typeof responseData === 'string') {
          errorMessage = responseData;
        }
        
        return { success: false, message: errorMessage };
      }
    } catch (error: any) {
      if (error.response) {
        const status = error.response.status;
        const responseData = error.response.data;
        
        let errorMessage = `Connection failed (${status})`;
        
        if (status === 401 || status === 403) {
          errorMessage = 'Authentication failed';
          
          if (typeof responseData === 'object' && responseData?.error) {
            if (responseData.error.type === 'authentication_error') {
              errorMessage = `Authentication failed: ${responseData.error.message || 'Invalid API token'}`;
            }
          }
        } else if (typeof responseData === 'object' && responseData?.error) {
          errorMessage = `${responseData.error.type || 'error'}: ${responseData.error.message || 'Unknown error'}`;
        } else if (typeof responseData === 'string') {
          errorMessage = responseData;
        }
        
        return { success: false, message: errorMessage };
      } else if (error.code === 'ECONNREFUSED') {
        return { success: false, message: 'Cannot reach server (Connection refused). Check URL.' };
      } else if (error.code === 'ENOTFOUND') {
        return { success: false, message: 'Cannot reach server (Host not found). Check URL.' };
      } else {
        return { success: false, message: `Connection error: ${error.message}` };
      }
    }
  }

  private buildUrl(baseUrl: string, path: string): string {
    if (path.startsWith('/v1') || path.includes('/v1/')) {
      return `${baseUrl}${path}`;
    }
    return `${baseUrl}/v1${path}`;
  }

  private createErrorResponse(status: number, message: string): Error {
    const error = new Error(message) as any;
    error.status = status;
    return error;
  }
}
