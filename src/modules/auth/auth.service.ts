import { Injectable } from '@nestjs/common';
import { UsersService } from '../users/index.js';

/** Sign-in use cases, implemented in task #2; signing in checks the user's credentials. */
@Injectable()
export class AuthService {
    constructor(private readonly users: UsersService) {}
}
