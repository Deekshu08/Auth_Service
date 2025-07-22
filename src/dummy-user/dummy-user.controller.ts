import { Body, Controller, Get, Post, Req, UseGuards } from "@nestjs/common";
import { FakeUserService } from "./dummy-user.service";
import { CreateFakeUserDto } from "./dto/dummy-user.dto";
import { JwtAuthGuard } from "../guards/jwt-auth.guard";

@Controller("fake-user")
export class FakeUserController {
  constructor(private readonly fakeUserService: FakeUserService) {}

  @Post("generate-token")
  async generateToken(@Body() dto: CreateFakeUserDto) {
    console.log("DTO received:", dto);
    return this.fakeUserService.generateFakeUserToken(dto);
  }
}
