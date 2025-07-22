import { IsString, IsEmail } from "class-validator";

export class CreateFakeUserDto {
  @IsString()
  userId!: string;

  @IsEmail()
  email!: string;

  @IsString()
  username!: string;

  @IsString()
  fullName!: string;
}
