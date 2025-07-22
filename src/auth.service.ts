import { Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Model, Types } from "mongoose";
import { UserSession } from "./schema/user-session.schema";
import { InjectModel } from "@nestjs/mongoose";
import { OAuth2Client } from "google-auth-library";
import { RedisService } from "./redis/redis.service";
import { RpcException } from "@nestjs/microservices";
import { Admin } from "./schema/admin-session.schema";
import { v4 as uuidv4 } from "uuid";
import { status } from "@grpc/grpc-js";

interface ValidateTokenResponse {
  userId: string;
  email: string;
  role: string;
  issuedAt: number;
  expiresAt: number;
}

@Injectable()
export class AuthService {
  private oauth2Client: OAuth2Client;
  constructor(
    private jwtService: JwtService,
    private readonly redisService: RedisService,
    @InjectModel(UserSession.name) private sessionModel: Model<UserSession>,
    @InjectModel(Admin.name) private adminModel: Model<Admin>
  ) {
    this.oauth2Client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
  }

  async generateToken(payload: {
    userId: string;
    email: string;
    role: string;
    deviceId?: string;
    ipAddress?: string;
    userAgent?: string;
  }) {
    try {
      console.log(payload);
      const access_token = this.jwtService.sign(payload, {
        expiresIn: "70d",
        subject: payload.userId,
      });

      const refresh_token = this.jwtService.sign(payload, {
        expiresIn: "70d",
        subject: payload.userId,
      });
      console.log(access_token, refresh_token);
      await this.sessionModel.create({
        refreshToken: refresh_token,
        userId: payload.userId,
        deviceId: payload.deviceId,
        status: "active",
      });

      await this.redisService.set(
        `access_token:${payload.userId}:${payload.deviceId}`,
        access_token,
        6048000
      );

      const response = { access_token, refresh_token };
      console.log(response);
      return response;
    } catch (err) {
      console.error("[GenerateToken] Internal Error:", err);
      throw err;
    }
  }

  // async validateToken(request: {
  //   access_token: string;
  // }): Promise<ValidateTokenResponse> {
  //   try {
  //     console.log(
  //       "Received gRPC request object:",
  //       JSON.stringify(request, null, 2)
  //     );

  //     console.log("Validating token:", request.access_token);

  //     const token = request.access_token.startsWith("Bearer ")
  //       ? request.access_token.slice(7)
  //       : request.access_token;

  //     const decoded = this.jwtService.verify(token, {
  //       secret: process.env.JWT_ACCESS_SECRET,
  //     });
  //     console.log("Token decoded successfully:", decoded);
  //     const userId = decoded.userId;

  //     if (!userId) {
  //       console.error("Token validation failed: Missing userId", {
  //         userId,
  //       });
  //       throw new RpcException({
  //         code: status.INVALID_ARGUMENT,
  //         message: "Missing userId or deviceId in token",
  //       });
  //     }

  //     return {
  //       userId,
  //       email: decoded.email,
  //       role: decoded.role,
  //       issuedAt: decoded.iat,
  //       expiresAt: decoded.exp,
  //     };
  //   } catch (err) {
  //     console.error("Token validation failed:", err);
  //     if (err instanceof RpcException) {
  //       throw err;
  //     }
  //     throw new RpcException({
  //       code: status.UNAUTHENTICATED,
  //       message: "Invalid or expired token",
  //     });
  //   }
  // }

  async validateToken(request: {
    access_token: string;
  }): Promise<ValidateTokenResponse> {
    try {
      console.log(
        "Received gRPC request object:",
        JSON.stringify(request, null, 2)
      );

      if (!request.access_token) {
        console.error("ERROR: Access token missing in request!", request);
        throw new RpcException({
          code: status.UNAUTHENTICATED,
          message: "Access token is missing",
        });
      }

      console.log("Validating token:", request.access_token);

      const token = request.access_token.startsWith("Bearer ")
        ? request.access_token.slice(7)
        : request.access_token;

      console.log("Extracted Token Before Verification:", token);

      const decoded = this.jwtService.verify(token, {
        secret: process.env.JWT_ACCESS_SECRET,
      });
      console.log(decoded)
      console.log(
        "Token successfully decoded:",
        JSON.stringify(decoded, null, 2)
      );

      const userId = decoded.userId;

      if (!userId) {
        console.error("Token validation failed: Missing userId", { userId });
        throw new RpcException({
          code: status.INVALID_ARGUMENT,
          message: "Missing userId or deviceId in token",
        });
      }
      const response = {
        userId,
        email: decoded.email,
        role: decoded.role,
        deviceId: decoded.deviceId,
        issuedAt: decoded.iat,
        expiresAt: decoded.exp,
      };

      console.log(
        "Sending gRPC response to Chat Service:",
        JSON.stringify(response, null, 2)
      );

      return response;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Unknown error";
      console.error("Token validation failed:", errorMessage);
      throw new RpcException({
        code: status.UNAUTHENTICATED,
        message: "Invalid or expired token",
      });
    }
  }

  async saveUserSession(
    userId: string,
    refreshToken: string,
    deviceId: string
  ) {
    const session = new this.sessionModel({
      userId,
      refreshToken,
      deviceId,
      status: "active",
    });

    await session.save();
  }

  async regenerateAccessToken({
    userId,
    deviceId,
    refreshToken,
  }: {
    userId: string;
    deviceId: string;
    refreshToken: string;
  }): Promise<{ access_token: string }> {
    try {
      const session = await this.sessionModel.findOne({
        userId,
        deviceId,
        refreshToken,
      });

      if (!session) {
        throw new UnauthorizedException("Invalid or expired refresh token");
      }

      const decoded = this.jwtService.verify(refreshToken);

      const newAccessToken = this.jwtService.sign(
        {
          userId,
          email: decoded.email,
          role: decoded.role,
          deviceId,
        },
        {
          expiresIn: "15m",
          subject: userId,
        }
      );

      await this.redisService.set(
        `access_token:${userId}:${deviceId}`,
        newAccessToken,
        900 // 15 minutes
      );

      return { access_token: newAccessToken };
    } catch (err) {
      console.error("[regenerateAccessToken] Error:", err);
      throw new UnauthorizedException("Token regeneration failed");
    }
  }

  async googleSignup(googleToken: string, deviceId: string) {
    const ticket = await this.oauth2Client.verifyIdToken({
      idToken: googleToken,
      audience: process.env.GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();

    if (!payload) {
      throw new Error("Failed to verify Google token: Payload is undefined");
    }

    const userId = payload.sub;
    const email = payload.email;
    const name = payload.name;

    if (!userId || !email || !name) {
      throw new Error(
        "Missing required user information in Google token payload"
      );
    }

    const tokens = await this.generateToken({ userId, email, role: "user" });

    await this.saveUserSession(userId, tokens.refresh_token, deviceId);

    return {
      ...tokens,
      email,
      name,
    };
  }

  async logout(userId: string, deviceId: string) {
    try {
      await this.redisService.del(`access_token:${userId}:${deviceId}`);

      const session = await this.sessionModel.findOneAndUpdate(
        { userId, deviceId, status: "active" },
        { status: "inactive" },
        { new: true }
      );

      if (!session) {
        throw new RpcException({
          code: 16,
          message: "Session not found or already inactive",
        });
      }

      return { message: "Logout successful" };
    } catch (error) {
      console.error("[AuthService Logout Error]", error);
      throw new RpcException({
        code: 13,
        message: "Logout failed",
      });
    }
  }
}
