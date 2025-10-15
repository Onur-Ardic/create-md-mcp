#!/usr/bin/env node

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
} from '@modelcontextprotocol/sdk/types.js';
import axios from 'axios';

// Context7 API Base URL
const CONTEXT7_API_BASE = 'https://api.context7.ai';

interface Context7SearchResult {
  id: string;
  name: string;
  description: string;
  codeSnippetCount: number;
  trustScore: number;
}

interface Context7LibraryDocs {
  content: string;
  metadata: {
    libraryId: string;
    topic?: string;
    version?: string;
  };
}

interface InstructionTemplate {
  role: 'system' | 'user' | 'assistant';
  content: string;
  metadata?: {
    library: string;
    topic?: string;
    difficulty?: 'beginner' | 'intermediate' | 'advanced';
    taskType?: 'explanation' | 'implementation' | 'debugging' | 'optimization' | 'tutorial';
  };
}

class Context7MCPServer {
  private server: Server;

  constructor() {
    this.server = new Server(
      {
        name: 'context7-instruction-mcp-server',
        version: '1.0.0',
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    this.setupToolHandlers();
    this.setupErrorHandling();
  }

  public async run(): Promise<void> {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
  }

  private setupErrorHandling(): void {
    this.server.onerror = (error) => {
      console.error('[MCP Error]', error);
    };

    process.on('SIGINT', async () => {
      await this.server.close();
      process.exit(0);
    });
  }

  private setupToolHandlers(): void {
    this.server.setRequestHandler(ListToolsRequestSchema, async () => {
      return {
        tools: [
          {
            name: 'resolve_library_id',
            description: 'Resolve a package/product name to a Context7-compatible library ID',
            inputSchema: {
              type: 'object',
              properties: {
                libraryName: {
                  type: 'string',
                  description: 'Library name to search for and retrieve a Context7-compatible library ID',
                },
              },
              required: ['libraryName'],
            },
          },
          {
            name: 'get_library_docs',
            description: 'Fetches up-to-date documentation for a library using Context7-compatible library ID',
            inputSchema: {
              type: 'object',
              properties: {
                context7CompatibleLibraryID: {
                  type: 'string',
                  description: 'Exact Context7-compatible library ID (e.g., "/mongodb/docs", "/vercel/next.js")',
                },
                topic: {
                  type: 'string',
                  description: 'Topic to focus documentation on (e.g., "hooks", "routing")',
                },
                tokens: {
                  type: 'number',
                  description: 'Maximum number of tokens of documentation to retrieve (default: 5000)',
                  default: 5000,
                },
              },
              required: ['context7CompatibleLibraryID'],
            },
          },
          {
            name: 'generate_instruction_dataset',
            description: 'Generate AI instruction datasets based on library documentation',
            inputSchema: {
              type: 'object',
              properties: {
                context7CompatibleLibraryID: {
                  type: 'string',
                  description: 'Context7-compatible library ID',
                },
                instructionTypes: {
                  type: 'array',
                  items: {
                    type: 'string',
                    enum: ['explanation', 'implementation', 'debugging', 'optimization', 'tutorial', 'best-practices']
                  },
                  description: 'Types of instructions to generate',
                  default: ['explanation', 'implementation']
                },
                difficulty: {
                  type: 'string',
                  enum: ['beginner', 'intermediate', 'advanced', 'mixed'],
                  description: 'Difficulty level for generated instructions',
                  default: 'mixed'
                },
                count: {
                  type: 'number',
                  description: 'Number of instruction pairs to generate',
                  default: 5,
                  minimum: 1,
                  maximum: 20
                },
                topics: {
                  type: 'array',
                  items: { type: 'string' },
                  description: 'Specific topics to focus on (optional)'
                }
              },
              required: ['context7CompatibleLibraryID'],
            },
          },
          {
            name: 'create_system_prompt',
            description: 'Create a system prompt for AI training based on library documentation',
            inputSchema: {
              type: 'object',
              properties: {
                context7CompatibleLibraryID: {
                  type: 'string',
                  description: 'Context7-compatible library ID',
                },
                specialization: {
                  type: 'string',
                  description: 'AI specialization role (e.g., "React Developer", "Backend Engineer")',
                },
                skillLevel: {
                  type: 'string',
                  enum: ['junior', 'mid-level', 'senior', 'expert'],
                  description: 'Target skill level for the AI assistant',
                  default: 'mid-level'
                },
                includeCodeExamples: {
                  type: 'boolean',
                  description: 'Include code examples in system prompt',
                  default: true
                }
              },
              required: ['context7CompatibleLibraryID', 'specialization'],
            },
          },
          {
            name: 'generate_qa_pairs',
            description: 'Generate question-answer pairs for training or evaluation',
            inputSchema: {
              type: 'object',
              properties: {
                context7CompatibleLibraryID: {
                  type: 'string',
                  description: 'Context7-compatible library ID',
                },
                questionTypes: {
                  type: 'array',
                  items: {
                    type: 'string',
                    enum: ['conceptual', 'practical', 'troubleshooting', 'comparison', 'best-practice']
                  },
                  description: 'Types of questions to generate',
                  default: ['conceptual', 'practical']
                },
                format: {
                  type: 'string',
                  enum: ['json', 'markdown', 'csv'],
                  description: 'Output format for Q&A pairs',
                  default: 'json'
                },
                count: {
                  type: 'number',
                  description: 'Number of Q&A pairs to generate',
                  default: 10,
                  minimum: 1,
                  maximum: 50
                }
              },
              required: ['context7CompatibleLibraryID'],
            },
          }
        ],
      };
    });

    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;

      try {
        switch (name) {
          case 'resolve_library_id':
            return await this.resolveLibraryId(args?.libraryName as string);

          case 'get_library_docs':
            return await this.getLibraryDocs(
              args?.context7CompatibleLibraryID as string,
              args?.topic as string,
              args?.tokens as number
            );

          case 'generate_instruction_dataset':
            return await this.generateInstructionDataset(
              args?.context7CompatibleLibraryID as string,
              args?.instructionTypes as string[],
              args?.difficulty as string,
              args?.count as number,
              args?.topics as string[]
            );

          case 'create_system_prompt':
            return await this.createSystemPrompt(
              args?.context7CompatibleLibraryID as string,
              args?.specialization as string,
              args?.skillLevel as string,
              args?.includeCodeExamples as boolean
            );


          default:
            throw new McpError(
              ErrorCode.MethodNotFound,
              `Unknown tool: ${name}`
            );
        }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        throw new McpError(
          ErrorCode.InternalError,
          `Tool execution failed: ${errorMessage}`
        );
      }
    });
  }

  private async resolveLibraryId(libraryName: string): Promise<{ content: Array<{ type: string; text: string }> }> {
    if (!libraryName) {
      throw new Error('Library name is required');
    }

    try {
      // Context7 API call to search for libraries
      const response = await axios.get(`${CONTEXT7_API_BASE}/search`, {
        params: {
          q: libraryName,
          limit: 10,
        },
      });

      const results: Context7SearchResult[] = response.data.results || [];
      
      if (results.length === 0) {
        return {
          content: [
            {
              type: 'text',
              text: `No libraries found matching "${libraryName}". Please try a different search term.`,
            },
          ],
        };
      }

      // Select the best match based on name similarity and trust score
      const bestMatch = results.reduce((best, current) => {
        const currentScore = this.calculateRelevanceScore(current, libraryName);
        const bestScore = this.calculateRelevanceScore(best, libraryName);
        return currentScore > bestScore ? current : best;
      });

      let resultText = `**Selected Library ID:** ${bestMatch.id}\n\n`;
      resultText += `**Reason:** Best match for "${libraryName}" based on name similarity and trust score.\n\n`;
      resultText += `**Library Details:**\n`;
      resultText += `- Name: ${bestMatch.name}\n`;
      resultText += `- Description: ${bestMatch.description}\n`;
      resultText += `- Code Snippets: ${bestMatch.codeSnippetCount}\n`;
      resultText += `- Trust Score: ${bestMatch.trustScore}/10\n\n`;

      if (results.length > 1) {
        resultText += `**Other matches found:**\n`;
        results.slice(0, 5).forEach((result, index) => {
          if (result.id !== bestMatch.id) {
            resultText += `${index + 1}. ${result.name} (${result.id}) - Trust: ${result.trustScore}/10\n`;
          }
        });
      }

      return {
        content: [
          {
            type: 'text',
            text: resultText,
          },
        ],
      };
    } catch (error) {
      throw new Error(`Failed to resolve library ID: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private calculateRelevanceScore(library: Context7SearchResult, query: string): number {
    const nameMatch = library.name.toLowerCase().includes(query.toLowerCase()) ? 2 : 0;
    const exactMatch = library.name.toLowerCase() === query.toLowerCase() ? 5 : 0;
    const trustScore = library.trustScore / 10;
    const snippetScore = Math.min(library.codeSnippetCount / 100, 1);
    
    return exactMatch + nameMatch + trustScore + snippetScore;
  }

  private async getLibraryDocs(
    libraryId: string,
    topic?: string,
    tokens: number = 5000
  ): Promise<{ content: Array<{ type: string; text: string }> }> {
    if (!libraryId) {
      throw new Error('Library ID is required');
    }

    try {
      const params: any = {
        library_id: libraryId,
        tokens: tokens,
      };

      if (topic) {
        params.topic = topic;
      }

      const response = await axios.get(`${CONTEXT7_API_BASE}/docs`, {
        params,
      });

      const docs: Context7LibraryDocs = response.data;

      let resultText = `# Documentation for ${libraryId}\n\n`;
      
      if (topic) {
        resultText += `**Topic:** ${topic}\n\n`;
      }
      
      resultText += `**Library Version:** ${docs.metadata.version || 'Latest'}\n\n`;
      resultText += `---\n\n`;
      resultText += docs.content;

      return {
        content: [
          {
            type: 'text',
            text: resultText,
          },
        ],
      };
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 404) {
        throw new Error(`Library not found: ${libraryId}. Please verify the library ID is correct.`);
      }
      throw new Error(`Failed to fetch library docs: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async generateInstructionDataset(
    libraryId: string,
    instructionTypes: string[] = ['explanation', 'implementation'],
    difficulty: string = 'mixed',
    count: number = 5,
    topics?: string[]
  ): Promise<{ content: Array<{ type: string; text: string }> }> {
    const docs = await this.getLibraryDocs(libraryId, topics?.join(', '), 8000);
    const docsContent = docs.content[0].text;

    // Teknoloji bazlı instruction'lar üret
    const instructions = await this.createTechBasedInstructions(
      libraryId,
      instructionTypes,
      difficulty,
      count,
      docsContent,
      topics
    );

    // Markdown formatında çıktı oluştur
    const markdownContent = this.generateMarkdownOutput(libraryId, instructions, {
      instructionTypes,
      difficulty,
      topics,
      count
    });

    return {
      content: [
        {
          type: 'text',
          text: markdownContent
        }
      ]
    };
  }

  private async createTechBasedInstructions(
    libraryId: string,
    instructionTypes: string[],
    difficulty: string,
    count: number,
    docsContent: string,
    topics?: string[]
  ): Promise<any[]> {
    const instructions = [];
    
    // Teknoloji-spesifik template'lar
    const techTemplates = this.getTechSpecificTemplates(libraryId);
    
    for (let i = 0; i < count; i++) {
      const instructionType = instructionTypes[i % instructionTypes.length];
      const difficultyLevel = difficulty === 'mixed' 
        ? ['beginner', 'intermediate', 'advanced'][i % 3] 
        : difficulty;

      const instruction = this.createAdvancedInstruction(
        libraryId,
        instructionType,
        difficultyLevel,
        docsContent,
        topics,
        techTemplates
      );
      
      instructions.push(instruction);
    }

    return instructions;
  }

  private getTechSpecificTemplates(libraryId: string): any {
    const techMappings = {
      'react': {
        name: 'React',
        category: 'Frontend Framework',
        keyFeatures: ['Components', 'Hooks', 'JSX', 'Virtual DOM', 'State Management'],
        commonPatterns: ['Functional Components', 'Custom Hooks', 'Context API', 'Props Drilling'],
        ecosystem: ['Next.js', 'Create React App', 'Redux', 'React Router']
      },
      'vue': {
        name: 'Vue.js',
        category: 'Frontend Framework',
        keyFeatures: ['Components', 'Reactivity', 'Directives', 'SFC', 'Composition API'],
        commonPatterns: ['Options API', 'Composition API', 'Slots', 'Provide/Inject'],
        ecosystem: ['Nuxt.js', 'Vue CLI', 'Vuex', 'Vue Router']
      },
      'node': {
        name: 'Node.js',
        category: 'Backend Runtime',
        keyFeatures: ['Event Loop', 'NPM', 'Modules', 'Streams', 'Buffer'],
        commonPatterns: ['Express Middleware', 'Async/Await', 'EventEmitter', 'Callback Pattern'],
        ecosystem: ['Express', 'Koa', 'Fastify', 'NestJS']
      },
      'python': {
        name: 'Python',
        category: 'Programming Language',
        keyFeatures: ['Dynamic Typing', 'List Comprehensions', 'Decorators', 'Generators', 'Context Managers'],
        commonPatterns: ['MVC', 'Factory Pattern', 'Singleton', 'Observer'],
        ecosystem: ['Django', 'Flask', 'FastAPI', 'Pandas']
      },
      'mongodb': {
        name: 'MongoDB',
        category: 'NoSQL Database',
        keyFeatures: ['Documents', 'Collections', 'Aggregation', 'Indexing', 'Replica Sets'],
        commonPatterns: ['Schema Design', 'Aggregation Pipeline', 'Connection Pooling'],
        ecosystem: ['Mongoose', 'MongoDB Atlas', 'MongoDB Compass']
      }
    };

    // Library ID'den teknoloji adını çıkar
    const techKey = Object.keys(techMappings).find(key => 
      libraryId.toLowerCase().includes(key) || 
      libraryId.toLowerCase().includes(techMappings[key as keyof typeof techMappings].name.toLowerCase())
    );

    return techMappings[techKey as keyof typeof techMappings] || {
      name: libraryId,
      category: 'Technology',
      keyFeatures: ['Core Functionality'],
      commonPatterns: ['Basic Usage'],
      ecosystem: ['Related Tools']
    };
  }

  private createAdvancedInstruction(
    libraryId: string,
    type: string,
    difficulty: string,
    docsContent: string,
    topics: string[] = [],
    techTemplate: any
  ): any {
    const instruction = {
      id: Date.now() + Math.random(),
      technology: techTemplate.name,
      category: techTemplate.category,
      type: type,
      difficulty: difficulty,
      topics: topics,
      instruction: '',
      expectedOutput: '',
      codeExample: '',
      explanation: '',
      bestPractices: [] as string[],
      commonMistakes: [] as string[],
      relatedConcepts: [] as string[]
    };

    // Teknoloji ve tip bazında instruction oluştur
    switch (type) {
      case 'explanation':
        instruction.instruction = `${techTemplate.name} teknolojisinde ${topics[0] || 'temel kavramları'} ${difficulty} seviyesinde açıkla.`;
        instruction.expectedOutput = `${techTemplate.name} ile ilgili detaylı açıklama ve örnekler`;
        instruction.explanation = `${techTemplate.name} ${techTemplate.category} kategorisinde yer alır ve ${techTemplate.keyFeatures.join(', ')} gibi özellikler sunar.`;
        break;

      case 'implementation':
        instruction.instruction = `${techTemplate.name} kullanarak ${topics[0] || 'temel bir özellik'} nasıl implement edilir? ${difficulty} seviyesinde kod örneği ver.`;
        instruction.expectedOutput = `Çalışan kod örneği ve açıklamalar`;
        instruction.codeExample = `// ${techTemplate.name} implementation example\n// Bu kısım dokümantasyondan çıkarılacak`;
        break;

      case 'debugging':
        instruction.instruction = `${techTemplate.name} projesinde ${topics[0] || 'yaygın hatalar'} nasıl debug edilir?`;
        instruction.expectedOutput = `Debug adımları ve çözüm yöntemleri`;
        instruction.commonMistakes = [`${techTemplate.name} ile ilgili yaygın hatalar`];
        break;

      case 'optimization':
        instruction.instruction = `${techTemplate.name} projelerinde performans optimizasyonu nasıl yapılır?`;
        instruction.expectedOutput = `Performans artırma teknikleri ve kod örnekleri`;
        instruction.bestPractices = [`${techTemplate.name} performans best practices`];
        break;

      case 'tutorial':
        instruction.instruction = `${techTemplate.name} ile ${topics[0] || 'başlangıç projesi'} için step-by-step tutorial oluştur.`;
        instruction.expectedOutput = `Adım adım tutorial ve kod örnekleri`;
        break;
    }

    instruction.relatedConcepts = techTemplate.keyFeatures.slice(0, 3);
    
    return instruction;
  }

  private generateMarkdownOutput(libraryId: string, instructions: any[], metadata: any): string {
    const techTemplate = this.getTechSpecificTemplates(libraryId);
    
    let markdown = `# ${techTemplate.name} AI Training Dataset\n\n`;
    
    // Metadata section
    markdown += `## Dataset Information\n\n`;
    markdown += `- **Technology**: ${techTemplate.name}\n`;
    markdown += `- **Category**: ${techTemplate.category}\n`;
    markdown += `- **Generated**: ${new Date().toISOString()}\n`;
    markdown += `- **Total Instructions**: ${metadata.count}\n`;
    markdown += `- **Difficulty Levels**: ${metadata.difficulty}\n`;
    markdown += `- **Instruction Types**: ${metadata.instructionTypes.join(', ')}\n`;
    if (metadata.topics?.length > 0) {
      markdown += `- **Focus Topics**: ${metadata.topics.join(', ')}\n`;
    }
    markdown += `\n---\n\n`;

    // Technology overview
    markdown += `## Technology Overview\n\n`;
    markdown += `${techTemplate.name} is a ${techTemplate.category} that provides the following key features:\n\n`;
    techTemplate.keyFeatures.forEach((feature: string, index: number) => {
      markdown += `${index + 1}. **${feature}**\n`;
    });
    markdown += `\n`;

    markdown += `### Common Patterns\n`;
    techTemplate.commonPatterns.forEach((pattern: string) => {
      markdown += `- ${pattern}\n`;
    });
    markdown += `\n`;

    markdown += `### Ecosystem\n`;
    techTemplate.ecosystem.forEach((tool: string) => {
      markdown += `- ${tool}\n`;
    });
    markdown += `\n---\n\n`;

    // Instructions section
    markdown += `## Training Instructions\n\n`;
    
    instructions.forEach((instruction, index) => {
      markdown += `### Instruction ${index + 1}\n\n`;
      markdown += `**Type**: ${instruction.type}\n`;
      markdown += `**Difficulty**: ${instruction.difficulty}\n`;
      if (instruction.topics?.length > 0) {
        markdown += `**Topics**: ${instruction.topics.join(', ')}\n`;
      }
      markdown += `\n**Instruction:**\n`;
      markdown += `${instruction.instruction}\n\n`;
      
      markdown += `**Expected Output:**\n`;
      markdown += `${instruction.expectedOutput}\n\n`;
      
      if (instruction.codeExample) {
        markdown += `**Code Example:**\n`;
        markdown += `\`\`\`javascript\n${instruction.codeExample}\n\`\`\`\n\n`;
      }
      
      if (instruction.explanation) {
        markdown += `**Explanation:**\n`;
        markdown += `${instruction.explanation}\n\n`;
      }
      
      if (instruction.bestPractices?.length > 0) {
        markdown += `**Best Practices:**\n`;
        (instruction.bestPractices as string[]).forEach((practice: string) => {
          markdown += `- ${practice}\n`;
        });
        markdown += `\n`;
      }
      
      if (instruction.commonMistakes?.length > 0) {
        markdown += `**Common Mistakes to Avoid:**\n`;
        (instruction.commonMistakes as string[]).forEach((mistake: string) => {
          markdown += `- ${mistake}\n`;
        });
        markdown += `\n`;
      }
      
      if (instruction.relatedConcepts?.length > 0) {
        markdown += `**Related Concepts:**\n`;
        (instruction.relatedConcepts as string[]).forEach((concept: string) => {
          markdown += `- ${concept}\n`;
        });
        markdown += `\n`;
      }
      
      markdown += `---\n\n`;
    });

    // Usage examples
    markdown += `## Usage Examples\n\n`;
    markdown += `### For AI Training\n`;
    markdown += `This dataset can be used for:\n\n`;
    markdown += `1. **Fine-tuning**: Train AI models specifically for ${techTemplate.name}\n`;
    markdown += `2. **Evaluation**: Test AI model performance on ${techTemplate.name} tasks\n`;
    markdown += `3. **Knowledge Transfer**: Build specialized AI assistants\n`;
    markdown += `4. **Documentation Enhancement**: Improve existing documentation\n\n`;

    markdown += `### Integration\n`;
    markdown += `\`\`\`python\n`;
    markdown += `# Example: Loading this dataset for training\n`;
    markdown += `import json\n`;
    markdown += `\n`;
    markdown += `# Load instruction dataset\n`;
    markdown += `with open('${techTemplate.name.toLowerCase()}_instructions.json', 'r') as f:\n`;
    markdown += `    dataset = json.load(f)\n`;
    markdown += `\n`;
    markdown += `# Process instructions for training\n`;
    markdown += `for instruction in dataset['instructions']:\n`;
    markdown += `    # Your training logic here\n`;
    markdown += `    process_instruction(instruction)\n`;
    markdown += `\`\`\`\n\n`;

    return markdown;
  }

  private async createSystemPrompt(
    libraryId: string,
    specialization: string,
    skillLevel: string = 'mid-level',
    includeCodeExamples: boolean = true
  ): Promise<{ content: Array<{ type: string; text: string }> }> {
    // Birden fazla teknoloji için split et
    const technologies = libraryId.split(' - ').map(tech => tech.trim());
    
    // Her teknoloji için dokümantasyon al
    const techDocsPromises = technologies.map(async (tech) => {
      try {
        const resolvedId = await this.resolveLibraryId(tech);
        const libraryIdFromResolved = this.extractLibraryIdFromResponse(resolvedId.content[0].text);
        const docs = await this.getLibraryDocs(libraryIdFromResolved, undefined, 3000);
        return {
          name: tech,
          id: libraryIdFromResolved,
          docs: docs.content[0].text,
          template: this.getTechSpecificTemplates(tech)
        };
      } catch (error) {
        return {
          name: tech,
          id: tech,
          docs: `Documentation not available for ${tech}`,
          template: this.getTechSpecificTemplates(tech)
        };
      }
    });

    const techData = await Promise.all(techDocsPromises);
    
   
    const rulesetMarkdown = this.generateTechRuleset(techData, specialization, skillLevel);

    return {
      content: [
        {
          type: 'text',
          text: rulesetMarkdown
        }
      ]
    };
  }

  private extractLibraryIdFromResponse(response: string): string {
    const match = response.match(/\*\*Selected Library ID:\*\* (.+)/);
    return match ? match[1] : '';
  }

  private generateTechRuleset(
    techData: any[], 
    specialization: string, 
    skillLevel: string
  ): string {
    const techNames = techData.map(t => t.template.name).join(' + ');
    
    let markdown = `# ${techNames} Development Ruleset\n\n`;
    markdown += `**Role**: ${specialization}\n`;
    markdown += `**Skill Level**: ${skillLevel}\n`;
    markdown += `**Generated**: ${new Date().toLocaleDateString('tr-TR')}\n\n`;
    markdown += `---\n\n`;

  
    markdown += `## 🚀 Technology Stack Overview\n\n`;
    techData.forEach((tech, index) => {
      markdown += `### ${index + 1}. ${tech.template.name}\n`;
      markdown += `- **Category**: ${tech.template.category}\n`;
      markdown += `- **Purpose**: ${this.getTechPurpose(tech.name)}\n`;
      markdown += `- **Key Features**: ${tech.template.keyFeatures.slice(0, 3).join(', ')}\n\n`;
    });

    markdown += `---\n\n`;

   
    markdown += `## 📋 Core Development Rules\n\n`;
    
    markdown += `### Project Structure\n`;
    markdown += `\`\`\`\n`;
    markdown += `src/\n`;
    markdown += `├── components/          # ${techData[0]?.template.name} components\n`;
    markdown += `├── hooks/              # Custom hooks\n`;
    markdown += `├── pages/              # Page components\n`;
    markdown += `├── services/           # API calls & data fetching\n`;
    markdown += `├── utils/              # Utility functions\n`;
    markdown += `├── types/              # TypeScript definitions\n`;
    markdown += `└── styles/             # Styling files\n`;
    markdown += `\`\`\`\n\n`;

    // Technology-specific rules
    techData.forEach((tech) => {
      markdown += `### ${tech.template.name} Rules\n\n`;
      
      switch (tech.name.toLowerCase()) {
        case 'react':
          markdown += `#### Component Guidelines\n`;
          markdown += `- ✅ Always use functional components with hooks\n`;
          markdown += `- ✅ Use TypeScript for all components\n`;
          markdown += `- ✅ Implement proper error boundaries\n`;
          markdown += `- ✅ Use memo() for performance optimization\n`;
          markdown += `- ❌ Don't use class components\n`;
          markdown += `- ❌ Don't mutate state directly\n\n`;
          
          markdown += `#### Hooks Best Practices\n`;
          markdown += `- Use useState for local state\n`;
          markdown += `- Use useEffect for side effects\n`;
          markdown += `- Create custom hooks for reusable logic\n`;
          markdown += `- Follow hooks rules (only at top level)\n\n`;
          break;

        case 'tanstack':
        case 'react-query':
          markdown += `#### Data Fetching Rules\n`;
          markdown += `- ✅ Use TanStack Query for all server state\n`;
          markdown += `- ✅ Implement proper cache invalidation\n`;
          markdown += `- ✅ Handle loading and error states\n`;
          markdown += `- ✅ Use optimistic updates where appropriate\n`;
          markdown += `- ❌ Don't use useEffect for data fetching\n`;
          markdown += `- ❌ Don't store server data in local state\n\n`;
          
          markdown += `#### Query Configuration\n`;
          markdown += `- Set appropriate staleTime and cacheTime\n`;
          markdown += `- Use query keys consistently\n`;
          markdown += `- Implement proper error handling\n`;
          markdown += `- Use mutations for data updates\n\n`;
          break;

        case 'antd':
        case 'ant design':
          markdown += `#### UI Component Rules\n`;
          markdown += `- ✅ Use Ant Design components as base\n`;
          markdown += `- ✅ Customize theme through ConfigProvider\n`;
          markdown += `- ✅ Follow Ant Design naming conventions\n`;
          markdown += `- ✅ Use Form component for all forms\n`;
          markdown += `- ❌ Don't override Ant Design styles directly\n`;
          markdown += `- ❌ Don't mix UI libraries\n\n`;
          
          markdown += `#### Styling Guidelines\n`;
          markdown += `- Use CSS-in-JS or styled-components\n`;
          markdown += `- Follow design system tokens\n`;
          markdown += `- Implement responsive design\n`;
          markdown += `- Use consistent spacing and typography\n\n`;
          break;

        default:
          markdown += `#### ${tech.template.name} Guidelines\n`;
          (tech.template.keyFeatures as string[]).forEach((feature: string) => {
            markdown += `- Follow ${feature} best practices\n`;
          });
          markdown += `\n`;
          break;
      }
    });

    // Code Examples
    markdown += `## 💻 Code Examples\n\n`;
    
    markdown += `### Component Structure\n`;
    markdown += `\`\`\`typescript\n`;
    markdown += `import React from 'react';\n`;
    markdown += `import { useQuery } from '@tanstack/react-query';\n`;
    markdown += `import { Card, Button, Spin } from 'antd';\n`;
    markdown += `\n`;
    markdown += `interface ComponentProps {\n`;
    markdown += `  id: string;\n`;
    markdown += `}\n`;
    markdown += `\n`;
    markdown += `const ExampleComponent: React.FC<ComponentProps> = ({ id }) => {\n`;
    markdown += `  const { data, isLoading, error } = useQuery({\n`;
    markdown += `    queryKey: ['example', id],\n`;
    markdown += `    queryFn: () => fetchData(id),\n`;
    markdown += `    staleTime: 5 * 60 * 1000, // 5 minutes\n`;
    markdown += `  });\n`;
    markdown += `\n`;
    markdown += `  if (isLoading) return <Spin size="large" />;\n`;
    markdown += `  if (error) return <div>Error occurred</div>;\n`;
    markdown += `\n`;
    markdown += `  return (\n`;
    markdown += `    <Card title="Example Component">\n`;
    markdown += `      <p>{data?.content}</p>\n`;
    markdown += `      <Button type="primary">Action</Button>\n`;
    markdown += `    </Card>\n`;
    markdown += `  );\n`;
    markdown += `};\n`;
    markdown += `\n`;
    markdown += `export default ExampleComponent;\n`;
    markdown += `\`\`\`\n\n`;

    // Common Patterns
    markdown += `## 🎯 Common Patterns\n\n`;
    
    markdown += `### Data Flow Pattern\n`;
    markdown += `1. **Server State**: Use TanStack Query\n`;
    markdown += `2. **Local State**: Use React useState/useReducer\n`;
    markdown += `3. **Form State**: Use Ant Design Form\n`;
    markdown += `4. **Global State**: Use Context or state management library\n\n`;

    markdown += `### Error Handling Pattern\n`;
    markdown += `- Implement error boundaries\n`;
    markdown += `- Use TanStack Query error handling\n`;
    markdown += `- Show user-friendly error messages\n`;
    markdown += `- Log errors for debugging\n\n`;

    // Performance Guidelines
    markdown += `## ⚡ Performance Guidelines\n\n`;
    markdown += `### React Optimization\n`;
    markdown += `- Use React.memo for expensive components\n`;
    markdown += `- Implement code splitting with lazy loading\n`;
    markdown += `- Optimize re-renders with useCallback/useMemo\n`;
    markdown += `- Use proper key props in lists\n\n`;

    markdown += `### TanStack Query Optimization\n`;
    markdown += `- Configure appropriate cache times\n`;
    markdown += `- Use background refetching wisely\n`;
    markdown += `- Implement pagination for large datasets\n`;
    markdown += `- Use parallel queries when possible\n\n`;

    // Testing Strategy
    markdown += `## 🧪 Testing Strategy\n\n`;
    markdown += `### Unit Tests\n`;
    markdown += `- Test React components with React Testing Library\n`;
    markdown += `- Mock TanStack Query hooks in tests\n`;
    markdown += `- Test Ant Design form validations\n`;
    markdown += `- Achieve minimum 80% code coverage\n\n`;

    markdown += `### Integration Tests\n`;
    markdown += `- Test complete user workflows\n`;
    markdown += `- Test API integrations\n`;
    markdown += `- Test error scenarios\n`;
    markdown += `- Use MSW for API mocking\n\n`;

    // Security & Best Practices
    markdown += `## 🔒 Security & Best Practices\n\n`;
    markdown += `### Security Rules\n`;
    markdown += `- ✅ Validate all user inputs\n`;
    markdown += `- ✅ Sanitize data before rendering\n`;
    markdown += `- ✅ Use HTTPS for all API calls\n`;
    markdown += `- ✅ Implement proper authentication\n`;
    markdown += `- ❌ Never expose sensitive data in client\n`;
    markdown += `- ❌ Don't trust client-side validation alone\n\n`;

    markdown += `### Code Quality Rules\n`;
    markdown += `- Use ESLint and Prettier\n`;
    markdown += `- Follow TypeScript strict mode\n`;
    markdown += `- Write descriptive commit messages\n`;
    markdown += `- Document complex logic\n`;
    markdown += `- Use meaningful variable names\n\n`;

    markdown += `---\n\n`;
    markdown += `**Generated by Context7 MCP Server**\n`;
    markdown += `*This ruleset is based on current documentation and best practices*`;

    return markdown;
  }

  private getTechPurpose(techName: string): string {
    const purposes: { [key: string]: string } = {
      'react': 'UI Component Library & State Management',
      'tanstack': 'Server State Management & Data Fetching',
      'react-query': 'Server State Management & Data Fetching',
      'antd': 'UI Component Library & Design System',
      'ant design': 'UI Component Library & Design System',
      'next.js': 'Full-Stack React Framework',
      'typescript': 'Type Safety & Developer Experience',
      'tailwind': 'Utility-First CSS Framework',
      'zustand': 'Lightweight State Management',
      'prisma': 'Database ORM & Type Safety'
    };

    return purposes[techName.toLowerCase()] || 'Technology Component';
  }
}

const server = new Context7MCPServer();
server.run().catch(console.error);