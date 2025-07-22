import { Injectable } from "@nestjs/common";
import { AuthService } from "../auth.service";
import { CreateFakeUserDto } from "./dto/dummy-user.dto";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { UserDocument } from "./schema/fake-user.schema";

@Injectable()
export class FakeUserService {
  constructor(
    private readonly authService: AuthService,
    @InjectModel("User")
    private readonly userModel: Model<UserDocument>
  ) {}

  async generateFakeUserToken(dto: CreateFakeUserDto) {
    const existing = await this.userModel.findById(dto.userId);
    if (!existing) {
      await this.userModel.create({
        _id: dto.userId,
        email: dto.email,
        username: dto.username,
        fullName: dto.fullName,
      });
    }
    return this.authService.generateToken({
      userId: dto.userId,
      email: dto.email,
      role: "user",
      ipAddress: "127.0.0.1",
      userAgent: "FakeAgent",
    });
  }
}
